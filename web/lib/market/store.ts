// Tiroir Market — MarketStore sur Supabase (clé service, serveur seulement).
// Les tables market_* n'ont aucune politique RLS : rien n'est lisible ni
// inscriptible par la clé publique.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Actor, MarketStore, OrderRecord } from './engine'
import { marketConfig } from './config'
import { expireSaleOrder, saleSold, type SaleOrder } from './sales'
import { creditSaleInvoice } from './saleInvoiceServer'

const isSale = (o: OrderRecord) => !!o.source && o.source !== 'market'

export const ORDER_COLUMNS = 'id, source, object_id, sale_offer_id, auction_id, title, listing_id, buyer_id, seller_id, stripe_mode, rank, status, hand_delivery, fee_snapshot, price_cents, shipping_cents, buyer_total_cents, seller_net_cents, payment_intent_id, charge_id, transfer_id, refund_id, card_dispute_id, pay_by, paid_at, ship_by, shipped_at, release_at, released_at, donation_cents'

const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what} : ${error.message}`)
}

export function supabaseMarketStore(db: SupabaseClient): MarketStore {
  return {
    async getOrder(id) {
      const { data, error } = await db.from('market_orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle()
      fail('market_orders', error)
      return (data as OrderRecord | null) ?? null
    },
    async updateOrder(id, from, patch, actor: Actor, note) {
      const { data, error } = await db.from('market_orders')
        .update({ ...patch, last_actor: actor, last_note: note ?? null })
        .eq('id', id).eq('status', from).select('id')
      fail('market_orders (statut)', error)
      return (data ?? []).length === 1
    },
    async annotateOrder(id, patch) {
      const { error } = await db.from('market_orders').update(patch).eq('id', id)
      fail('market_orders (note)', error)
    },
    async hasOpenDispute(orderId) {
      const { count, error } = await db.from('market_disputes').select('id', { count: 'exact', head: true }).eq('order_id', orderId).is('decision', null)
      fail('market_disputes', error)
      return (count ?? 0) > 0
    },
    async closeOpenDisputes(orderId, decision, by, note) {
      const { error } = await db.from('market_disputes')
        .update({ decision, decided_at: new Date().toISOString(), decided_by: by, admin_note: note })
        .eq('order_id', orderId).is('decision', null)
      fail('market_disputes (décision)', error)
    },
    async sellerAccount(userId, mode) {
      const { data } = await db.from('market_sellers').select('stripe_account_id').eq('user_id', userId).eq('stripe_mode', mode).maybeSingle()
      return (data?.stripe_account_id as string | undefined) ?? null
    },
    async customerOf(userId, mode, stripe) {
      const { data } = await db.from('market_customers').select('stripe_customer_id').eq('user_id', userId).eq('stripe_mode', mode).maybeSingle()
      const existing = (data?.stripe_customer_id as string | undefined) ?? null
      if (existing || !stripe) return existing
      // Import à l'appel : server.ts importe déjà ce fichier.
      const { ensureCustomer } = await import('./server')
      const { data: u } = await db.auth.admin.getUserById(userId)
      return ensureCustomer(db, stripe, userId, u?.user?.email ?? null, mode)
    },
    async listingSold(order, at) {
      if (isSale(order)) return saleSold(db, order as SaleOrder, at)
      const { data: listing } = await db.from('market_listings').select('object_id').eq('id', order.listing_id).maybeSingle()
      await db.from('market_listings').update({ status: 'sold', updated_at: at }).eq('id', order.listing_id)
      if (listing?.object_id) {
        await db.from('objects').update({ status: 'sold', sold_at: at, sold_price: order.price_cents / 100 })
          .eq('id', listing.object_id).eq('user_id', order.seller_id)
      }
    },
    async listingBackToSeller(order) {
      if (isSale(order)) {
        // Remboursé : l'objet redevient « en vente » chez le vendeur.
        const o = order as SaleOrder
        const { data: a } = o.auction_id ? await db.from('auctions').select('object_ids').eq('id', o.auction_id).maybeSingle() : { data: null }
        const ids = Array.isArray(a?.object_ids) ? a!.object_ids as string[] : o.object_id ? [o.object_id] : []
        if (ids.length) {
          await db.from('objects').update({ status: 'for_sale', sold_at: null, sold_price: null })
            .in('id', ids).eq('user_id', order.seller_id).eq('listing_platform', 'tiroir')
        }
        // L'offre acceptée ne réserve plus l'objet.
        if (o.sale_offer_id) await db.from('sale_offers').update({ status: 'closed' }).eq('id', o.sale_offer_id).eq('status', 'accepted')
        return
      }
      const { data: listing } = await db.from('market_listings').select('object_id').eq('id', order.listing_id).maybeSingle()
      await db.from('market_listings').update({ status: 'ended_unsold', updated_at: new Date().toISOString() }).eq('id', order.listing_id)
      if (listing?.object_id) {
        // Seulement si l'objet est toujours marqué vendu par le Market.
        await db.from('objects').update({ status: 'owned', sold_at: null, sold_price: null, listing_platform: null, listed_at: null })
          .eq('id', listing.object_id).eq('user_id', order.seller_id).eq('listing_platform', 'tiroir_market')
      }
    },
    async dueOrders(now) {
      const [pay, ship, release] = await Promise.all([
        db.from('market_orders').select(ORDER_COLUMNS).eq('status', 'en_attente_paiement').lte('pay_by', now).limit(200),
        db.from('market_orders').select(ORDER_COLUMNS).eq('status', 'paye').lte('ship_by', now).limit(200),
        db.from('market_orders').select(ORDER_COLUMNS).eq('status', 'expedie').lte('release_at', now).limit(200),
      ])
      fail('échéances', pay.error ?? ship.error ?? release.error)
      return [...(pay.data ?? []), ...(ship.data ?? []), ...(release.data ?? [])] as OrderRecord[]
    },
    async closeDue(paymentHours) {
      const { data, error } = await db.rpc('market_close_due', { p_payment_hours: paymentHours })
      fail('market_close_due', error)
      return (data ?? []) as { listing_id: string; order_id: string | null; outcome: 'won' | 'unsold' }[]
    },
    async expireOrder(id, paymentHours) {
      const { data: row } = await db.from('market_orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle()
      if (row && isSale(row as OrderRecord)) return expireSaleOrder(db, { ...marketConfig(), paymentHours }, row as SaleOrder)
      const { data, error } = await db.rpc('market_expire_order', { p_order: id, p_payment_hours: paymentHours })
      fail('market_expire_order', error)
      const r = (data ?? {}) as { expired?: boolean; next_order?: string | null }
      return { expired: !!r.expired, next_order: r.next_order ?? null }
    },
    async listingInfo(listingId) {
      const { data } = await db.from('market_listings').select('seller_id, title').eq('id', listingId).maybeSingle()
      if (!data) return null
      const { data: bids } = await db.from('market_bids').select('bidder_id').eq('listing_id', listingId).limit(1000)
      return { seller_id: data.seller_id as string, title: data.title as string, bidders: Array.from(new Set((bids ?? []).map(b => b.bidder_id as string))) }
    },
    async saveInvoice(orderId, party, inv) {
      const { error } = await db.from('market_invoices').upsert({
        order_id: orderId, party, stripe_invoice_id: inv.id, number: inv.number, ht_cents: inv.htCents,
        vat_cents: inv.vatCents, hosted_url: inv.hostedUrl, pdf_url: inv.pdfUrl,
      }, { onConflict: 'order_id,party' })
      fail('market_invoices', error)
    },
    async hasInvoice(orderId, party) {
      const { data } = await db.from('market_invoices').select('order_id').eq('order_id', orderId).eq('party', party).maybeSingle()
      return !!data
    },
    async payoutHeld(sellerId) {
      const { data, error } = await db.from('market_tax_profiles').select('held_at, completed_at').eq('user_id', sellerId).maybeSingle()
      fail('market_tax_profiles', error)
      return !!data?.held_at && !data?.completed_at
    },
    async invoicesToCredit(orderId) {
      const { data, error } = await db.from('market_invoices').select('party, stripe_invoice_id').eq('order_id', orderId).is('credit_note_id', null)
      fail('market_invoices (avoirs)', error)
      return (data ?? []) as { party: 'seller' | 'buyer'; stripe_invoice_id: string }[]
    },
    async saveCreditNote(orderId, party, note) {
      const { error } = await db.from('market_invoices')
        .update({ credit_note_id: note.id, credit_note_number: note.number, credit_note_pdf: note.pdfUrl, credited_at: new Date().toISOString() })
        .eq('order_id', orderId).eq('party', party)
      fail('market_invoices (avoir)', error)
    },
    async purgeAddresses(now) {
      const { data, error } = await db.from('market_orders').update({ shipping_address: null })
        .lte('purge_after', now).not('shipping_address', 'is', null).select('id')
      fail('purge des adresses', error)
      return (data ?? []).length
    },
    async enqueue(n) {
      const { error } = await db.from('market_notifications')
        .upsert({ dedupe_key: n.key, user_id: n.userId, kind: n.kind, payload: n.payload ?? {} }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      if (error) console.error('[market] file d’e-mails', error.message)
    },
    async creditSaleInvoice(orderId) {
      await creditSaleInvoice(db, orderId)
    },
  }
}
