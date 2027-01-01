import { LegalSection } from '../../layout/LegalPage'
import { PRIVACY_EMAIL as CONTACT_EMAIL } from '../contacts'

// Politique de confidentialité — traduction anglaise (la version française fait foi).
export default function EnBody() {
  return (
    <>

      <LegalSection title="1. About">
        <p>TiROiR is a personal inventory management mobile app. It lets you photograph your belongings, create AI-enriched entries, and find them easily.</p>
        <p>This policy explains how we collect, use, and protect your personal data in accordance with the General Data Protection Regulation (GDPR) and applicable French law.</p>
      </LegalSection>

      <LegalSection title="2. Data we collect">
        <p>We only collect the data necessary for the service to work properly:</p>
        <ul>
          <li>Email address and password (authentication)</li>
          <li>Photos and images you upload</li>
          <li>Information about your items (title, description, status, location, attributes)</li>
          <li>Anonymized usage data (feature usage)</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. How we use your data">
        <p>Your data is used solely to:</p>
        <ul>
          <li>Provide and improve the app's features</li>
          <li>Generate item descriptions via our AI (on-demand processing only)</li>
          <li>Let you share selections of items through public links</li>
          <li>Send you essential communications (security, changes to the Terms)</li>
        </ul>
        <p><strong>We never sell your data to third parties.</strong></p>
      </LegalSection>

      <LegalSection title="4. Storage and security">
        <p>Your data is stored on secure servers operated by Supabase (European Union). Images are encrypted at rest and in transit. Access is protected by Row Level Security policies.</p>
        <p>Public share links only expose the information you have explicitly chosen to share.</p>
      </LegalSection>

      <LegalSection title="5. Data retention">
        <p>Your data is kept for as long as your account is active. You can request the complete deletion of your account and all your data by contacting us by email.</p>
        <p>Expired share links are automatically deleted after 90 days.</p>
      </LegalSection>

      <LegalSection title="6. Your rights (GDPR)">
        <p>Under the GDPR, you have the following rights:</p>
        <ul>
          <li>Right of access to your data</li>
          <li>Right to rectification</li>
          <li>Right to erasure ("right to be forgotten")</li>
          <li>Right to data portability</li>
          <li>Right to object to processing</li>
        </ul>
        <p>To exercise these rights, contact us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </LegalSection>

      <LegalSection title="7. Cookies and trackers">
        <p>The mobile app does not use cookies. The web version only uses technical cookies strictly necessary for authentication to work. No advertising or third-party tracking cookies are set.</p>
      </LegalSection>

      <LegalSection title="8. Third-party services">
        <p>We use the following services:</p>
        <ul>
          <li>Supabase — database and authentication (EU)</li>
          <li>Anthropic Claude — image analysis and value estimation (on-demand processing only)</li>
          <li>Google Gemini — photo retouching and thumbnail creation (processed only when you use these features)</li>
          <li>Expo / React Native — open-source mobile framework</li>
        </ul>
        <p>Each service is bound by a GDPR-compliant data processing agreement.</p>
      </LegalSection>

      <LegalSection title="9. Selling on other platforms (eBay, Nextdoor)">
        <p>This feature is optional: nothing is sent until you use it.</p>
        <p><strong>eBay.</strong> When you link your eBay account, eBay gives TiROiR access tokens that let it publish listings on your behalf. We never receive your eBay password. We keep:</p>
        <ul>
          <li>these tokens, encrypted (AES-256) before they are stored, and their expiry date;</li>
          <li>the IDs of your eBay seller policies (payment, returns, shipping);</li>
          <li>the shipping city and postcode you enter;</li>
          <li>the history of your listings: platform, format, price, status, link, and the details of any error returned by eBay.</li>
        </ul>
        <p>When you publish, we send eBay the item's title, description, condition, attributes (never its serial number, purchase price or location) and photos, through links valid for 7 days.</p>
        <p>Purpose: publishing the listings you request. Legal basis: performance of the service you chose to use (Article 6(1)(b) GDPR).</p>
        <p>Retention: the tokens are deleted as soon as you unlink your eBay account in TiROiR, or when your TiROiR account is deleted. You can also revoke this access from your eBay account settings. The listing history is deleted together with the item record. Listings already published stay on eBay, which processes them under its own privacy policy.</p>
        <p><strong>Nextdoor.</strong> The “Share on Nextdoor” button opens the Nextdoor website with pre-filled text (title, price, short description, link). TiROiR sends nothing to Nextdoor and receives no data from your Nextdoor account; we only record that you opened the share.</p>
      </LegalSection>

      <LegalSection title="10. Messages, offers and sales between members">
        <p>When you write to a seller or make them an offer (sale page, auction), the exchange goes through TiROiR's private messaging. If you don't have an account, we ask for a username and an email address.</p>
        <ul>
          <li>Your email address is <strong>never shown to the seller</strong>, nor to any other user: they only see your username. It is encrypted (AES-256) before being stored.</li>
          <li>It is used only to confirm that it is yours, to send you a copy of your offer and to let you know about replies, through our email delivery provider (Resend).</li>
          <li>Messages are encrypted in our database. Notification emails show the other party's username, the item's title, the amount of an offer and a link, never the text of messages.</li>
          <li>We keep the amount of offers and what happened to them (accepted, declined, counter-offer), and a fingerprint of the IP address to limit abuse.</li>
          <li>In auctions, participants see each bidder's first name and profile photo, and the amount of each bid. The seller is told of new bids by email, a bidder when they are outbid; at the end, the winner and the seller are put in touch in the messaging, and each gets an email with the other's username.</li>
        </ul>
        <p>Purpose: putting buyers and sellers in touch. Legal basis: performance of the service you request (Article 6(1)(b) GDPR) and, for preventing abuse, our legitimate interest (Article 6(1)(f)).</p>
        <p>Retention: a conversation, its offers and a guest's address are deleted 12 months after the last message; a message that was never confirmed, after 30 days. Anyone can delete a conversation from their messages at any time.</p>
        <p>Except for online payment (section 10a), TiROiR takes no part in the payment or the hand-over of the item, which happen directly between buyer and seller.</p>
      </LegalSection>

      <LegalSection title="10a. Online payments for sales">
        <p>When a seller has turned on online payments, the buyer can pay on TiROiR (see the <a href="/conditions-ventes">sale terms</a>). Payment is processed by <strong>Stripe</strong>, which acts as a separate data controller for card data, fraud prevention and seller identity verification, under its own privacy policy. TiROiR never sees card numbers or IBANs.</p>
        <ul>
          <li><strong>Buyer</strong>: we keep the order (item, amounts, dates, steps) and, for a postal delivery, the name and delivery address entered with Stripe. This address is shown only to the seller of that order, and deleted 90 days after the sale ends (payout or refund).</li>
          <li><strong>Seller</strong>: Stripe collects their identity, date of birth, address and bank details; TiROiR keeps only their Stripe account identifier and its status (active or not).</li>
          <li><strong>Reported problem</strong>: the buyer's reason and message are read by TiROiR to make a decision, then kept with the order.</li>
          <li><strong>Tax reporting (DAC7)</strong>: for sellers who exceed 30 sales or €2,000 in a year, TiROiR obtains from Stripe or asks for their name, date of birth, address, tax number and IBAN, and sends them to the French tax authorities, which may exchange them with other European Union countries.</li>
        </ul>
        <p>Purposes and legal bases: carrying out the sale and the payment (Article 6(1)(b) GDPR); legal accounting and tax obligations (Article 6(1)(c)); fraud prevention (legitimate interest, Article 6(1)(f)).</p>
        <p>Retention: orders and invoices, 10 years (accounting obligation); DAC7 data, 10 years after the year reported (article L102 AG of the French livre des procédures fiscales); the delivery address, 90 days after the sale ends.</p>
      </LegalSection>

      <LegalSection title="10b. Sales between businesses">
        <p>A seller who fills in their billing details sells as a business, with invoices (see the <a href="/conditions-ventes">sale terms</a>). Only businesses can then make them an offer, bid or pay; an offer without an account is not possible.</p>
        <ul>
        <li><strong>Seller&apos;s billing details</strong>: legal name, address, country, SIRET, VAT number if any, VAT scheme and invoice prefix.</li>
        <li><strong>Buyer&apos;s company details</strong>: legal name, country, SIRET or registration number, VAT number if any. We check the format of the numbers; we do not consult any register.</li>
        <li>These details appear on invoices and credit notes: the seller&apos;s are seen by the buyer, the buyer&apos;s by the seller, only for sales concluded between them.</li>
        <li><strong>Payout bank account</strong>: it stays with Stripe. To show it to the seller in “My sales”, we read the bank name and the last 4 digits of the IBAN from Stripe, without storing them.</li>
        </ul>
        <p>Purposes and legal bases: reserving business sales to companies and issuing invoices (performance of the service, Article 6(1)(b) GDPR; accounting and tax obligations, Article 6(1)(c)).</p>
        <p>Retention: the details, as long as the account exists (you can change them at any time, and they are deleted with the account); the invoices and credit notes that contain them, 10 years (accounting obligation).</p>
      </LegalSection>

      <LegalSection title="11. Minors">
        <p>TiROiR is not intended for people under 13. We do not knowingly collect personal data about children.</p>
      </LegalSection>

      <LegalSection title="12. Changes">
        <p>Any material change to this policy will be notified to you by email and in the app at least 30 days before it takes effect.</p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>For any questions about this policy or your personal data:</p>
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
