import Link from 'next/link'
import { LegalSection } from '../../layout/LegalPage'
import { CONTACT_EMAIL, MEDIATOR, SUPPORT_EMAIL } from '../contacts'
import { SALES_TERMS } from './terms'

// Sale terms between members — English translation; the French text prevails.
const T = SALES_TERMS

export default function EnBody() {
  return (
    <>
      <LegalSection title="1. What Tiroir does, and what it doesn't">
        <p>
          Tiroir lets its members sell their items to other members: fixed price, offers, auctions. When
          the seller has turned it on, the buyer can pay online, on Tiroir.
        </p>
        <p>
          <strong>Tiroir is not the seller.</strong> The sale contract is made directly between the seller
          and the buyer. Tiroir is an intermediary: it puts members in touch, collects the payment on the
          seller&apos;s behalf, holds it until the item is received, then pays it out. Tiroir does not check
          items, their condition or their authenticity, and never owns them at any point.
        </p>
        <p>
          These terms supplement the{' '}
          <Link href="/cgu" legacyBehavior passHref><a>terms of use</a></Link>.
          They apply to every sale paid online; by paying or by turning on online payments, you accept
          them.
        </p>
      </LegalSection>

      <LegalSection title="2. Two kinds of sales">
        <p>On Tiroir, a sale is either <strong>between individuals</strong> or <strong>between businesses</strong>. The seller decides: a seller who has filled in their billing details (“My sales”) sells as a business; without them, they sell as an individual. The sale page, the auction page and the link preview say which.</p>
        <p><strong>Between individuals.</strong> An individual sells their personal items, without an invoice, to any member. A business (shopkeeper, craftsperson, regular reseller) may not sell as an individual for its trade. Important for the buyer: between individuals, consumer protection rules do not apply. In particular, there is <strong>no 14-day right of withdrawal</strong> and no legal guarantee of conformity. The French Civil Code applies: the seller must hand over the item as described and is liable for hidden defects.</p>
        <p><strong>Between businesses, with an invoice.</strong> The seller acts for their business, and only businesses can make them an offer, bid or pay: the buyer declares the company they are buying for (legal name, country, SIRET or registration number, VAT number if any) in their company details, or uses their own billing details. Every sale paid online produces an invoice in the seller&apos;s name, addressed to the buying company, and a refund produces a credit note. Between businesses, consumer law does not apply either: no right of withdrawal; the French Civil and Commercial Codes apply, including the guarantee against hidden defects.</p>
        <p>In both cases, Tiroir adds its own protection: the payment stays blocked until the item is received (section 6).</p>
      </LegalSection>

      <LegalSection title="3. Who can sell and buy">
        <p>
          To pay or receive a payment online, you need a Tiroir account and must be an adult. To receive
          payments, the seller opens a payment account with <strong>Stripe</strong>, from &quot;My sales&quot;:
          Stripe checks their identity and bank details, under its own terms (Stripe Connected Account
          Agreement). Tiroir never has access to card numbers or the full IBAN: “My sales” only shows the bank and the last 4 digits, read from Stripe.
        </p>
        <p>
          &quot;Pay&quot; only appears if the seller&apos;s Stripe account is active, for a sale in euros
          between €{T.minEuros} and €{T.maxEuros.toLocaleString('en-GB')}. Otherwise, the sale is settled in
          person, directly between members, without Tiroir being involved.
        </p>
        <p>In a sale between businesses, the buyer must also have filled in their company details (or billing details). Tiroir checks the format of the numbers, not that the company exists: by filling in these details, the member declares they act for that company and is responsible for their accuracy.</p>
      </LegalSection>

      <LegalSection title="4. Price, postage and commission">
        <ul>
          <li>
            <strong>The buyer pays</strong> the agreed price (fixed price, accepted offer or winning bid),
            plus postage if the item is sent by post. No fee is added.
          </li>
          <li>
            <strong>Postage</strong> is set by the seller on their sale page and shown before payment. It
            goes entirely to the seller.
          </li>
          <li>
            <strong>Tiroir&apos;s commission</strong> is {T.feePercent}% of the price, all taxes included,
            deducted from what the seller receives. Postage is not included. Example: for a sale at
            €3,000, Tiroir keeps €150 and the seller receives €2,850. Stripe&apos;s fees are paid by
            Tiroir out of its commission. A commission invoice is sent to the seller.
          </li>
          <li>
            If the sale is refunded, Tiroir keeps <strong>no commission</strong>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Payment">
        <p>
          Payment is made by bank card (or Apple Pay / Google Pay) on a secure Stripe payment page.
          Deadlines to pay:
        </p>
        <ul>
          <li>
            after an accepted offer or a winning bid: <strong>{T.payHours} hours</strong>. After that, the
            offer no longer reserves the item; for an auction, the sale is offered to the next member above
            the reserve price, who also has {T.payHours} hours;
          </li>
          <li>at the fixed price (&quot;Buy now&quot;): the item is reserved for {T.fixedPayHours} hour while you pay.</li>
        </ul>
        <p>
          Once payment is received, the item is marked as sold, both members are put in touch in their
          messages and receive an email. For a postal delivery, the seller receives the delivery address
          entered by the buyer.
        </p>
      </LegalSection>

      <LegalSection title="6. Hand-over, receipt and payout to the seller">
        <ul>
          <li>
            <strong>In person</strong>: both members agree on a meeting in their messages. The seller has{' '}
            {T.handDays} days to hand over the item.
          </li>
          <li>
            <strong>By post</strong>: the seller sends the item within {T.shipDays} days, well packed,
            preferably with tracking.
          </li>
          <li>
            The seller states on the order page that they have handed over or sent the item. If they
            don&apos;t do so within the deadline, the buyer is refunded automatically.
          </li>
          <li>
            <strong>The payment is held by Stripe</strong>, on the seller&apos;s behalf, until the buyer
            confirms &quot;I&apos;ve received the item&quot;. Without confirmation or a reported problem, it
            is paid out {T.releaseDays} days after the hand-over or dispatch. The payout then reaches the
            seller&apos;s bank account according to Stripe&apos;s schedule.
          </li>
          <li>
            The buyer should only confirm receipt after checking the item: once confirmed, the seller is
            paid and Tiroir can no longer block the payment.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Refunds and problems">
        <ul>
          <li>
            <strong>The seller can refund the buyer</strong> from the order page, as long as they have not
            been paid (item can&apos;t be found, damaged, agreement between the two). The refund is in
            full: price and postage.
          </li>
          <li>
            <strong>The buyer can report a problem</strong> (item not received, or not matching the
            listing) before the seller is paid. The payment then stays blocked. Tiroir reviews the messages
            exchanged and the evidence provided by each side, and decides: pay the seller or refund the
            buyer. Tiroir replies
            by email, normally within 7 days.
          </li>
          <li>
            A refund goes back to the payment method used, usually within 5 to 10 days depending on the
            bank. The item received must then be returned to the seller if they ask, at their expense
            unless the buyer is at fault.
          </li>
          <li>
            If the buyer disputes the payment with their bank, the payout is suspended until the dispute
            is resolved. An abusive dispute may lead to the account being closed.
          </li>
          <li>
            Tiroir&apos;s decision does not take away anyone&apos;s right to go to court. After the payout,
            any disagreement about the item is settled directly between seller and buyer.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="8. What you can't sell on Tiroir">
        <p>
          The seller undertakes to describe the item honestly (condition, defects, real photos) and to own
          it. Prohibited items include: counterfeits and copies, stolen goods, weapons and ammunition,
          drugs and medicines, animals, tobacco and vaping products, alcohol, items containing protected
          species (ivory…), hateful items, adult content, transport tickets, event tickets resold above
          face value, bank cards, accounts or personal data, and anything whose sale is prohibited by law.
        </p>
        <p>
          Tiroir may remove a sale, block a payment or close an account in case of fraud, a prohibited
          item or a serious breach, after informing the member of the reasons, except in an emergency. To
          report a sale: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="9. How sales are shown">
        <p>
          Tiroir does not rank sales and sells no promotion: a sale is visible to the people the seller
          sends its link to. Offers appear in order of arrival; bids by amount, then by order of arrival
          for equal amounts. Tiroir has no equity ties with sellers and is paid only through the
          commission in section 4. There are no customer reviews on Tiroir.
        </p>
      </LegalSection>

      <LegalSection title="10. Sellers' tax obligations">
        <p>
          Income from online sales must, depending on the case, be declared. Occasionally selling your own
          second-hand items is generally not taxable: the capital gain on a piece of furniture or other
          movable item sold for €{T.taxExemptEuros.toLocaleString('en-GB')} or less is exempt (article 150 UA
          of the code général des impôts). This is not the case for a buying-and-reselling activity, nor
          for the sale of precious metals, jewellery, works of art, collectibles or antiques, which have
          their own rules.
        </p>
        <p>
          To find out more:{' '}
          <a href="https://www.impots.gouv.fr" target="_blank" rel="noopener noreferrer">impots.gouv.fr</a>
          {' '}and{' '}
          <a href="https://www.urssaf.fr/accueil/particulier.html" target="_blank" rel="noopener noreferrer">urssaf.fr</a>.
          This information is shown to the seller at each sale (article 242 bis of the code général des
          impôts).
        </p>
        <p>
          <strong>DAC7 reporting.</strong> Like every platform, Tiroir must report each year to the tax
          authorities the sellers who made at least {T.dac7Sales} sales or more than{' '}
          €{T.dac7Euros.toLocaleString('en-GB')} in sales during the year (article 1649 ter A of the code
          général des impôts, European &quot;DAC7&quot; directive). To do so, Tiroir obtains from Stripe, or
          asks the seller for, their name, date of birth, address, tax number and IBAN. Before 31 January,
          Tiroir sends each seller concerned a summary of their sales and commissions for the previous
          year, which is also sent to the tax authorities.
        </p>
        <p><strong>Business seller.</strong> Their sales are part of their business and are declared with it. By filling in their billing details, they authorise Tiroir to issue, in their name and on their behalf, the invoices and credit notes for their sales paid online, numbered without gaps; they remain responsible for their content, for the VAT scheme they chose (exemption, VAT, margin scheme) and for paying any VAT due.</p>
      </LegalSection>

      <LegalSection title="11. Personal data">
        <p>
          For a sale paid online, each party sees the other&apos;s username; for a postal delivery, the
          seller also receives the buyer&apos;s name and delivery address, for that sale only. Stripe
          processes payment and identity data as a separate controller. Details, and retention periods,
          are in the{' '}
          <Link href="/privacy" legacyBehavior passHref><a>privacy policy</a></Link>.
        </p>
      </LegalSection>

      <LegalSection title="12. Liability">
        <p>
          Tiroir is responsible for its service: collecting, holding and paying out the payment as
          described here. It is not responsible for the item, its description, its conformity, its
          hand-over or the commitments made between members, which are matters for the seller and the
          buyer. Shipping is the seller&apos;s responsibility until delivery.
        </p>
      </LegalSection>

      <LegalSection title="13. Complaints and mediation">
        <p>
          For any complaint about Tiroir&apos;s service:{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. If you&apos;re not satisfied with the
          answer, you can use a consumer mediator free of charge
          {MEDIATOR ? <>: {MEDIATOR.name}, <a href={MEDIATOR.url} target="_blank" rel="noopener noreferrer">{MEDIATOR.url.replace(/^https?:\/\//, '')}</a>.</> : '.'}
        </p>
        <p>Consumer mediation is for consumers only: it does not apply to sales between businesses, where a dispute is settled amicably with Tiroir, then before the competent courts.</p>
      </LegalSection>

      <LegalSection title="14. Changes and governing law">
        <p>
          Tiroir may change these terms; significant changes are announced at least 30 days in advance.
          A sale in progress remains governed by the terms in force at the time of payment. These terms
          are governed by French law, subject to the protective rules of the consumer&apos;s country of
          residence.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
