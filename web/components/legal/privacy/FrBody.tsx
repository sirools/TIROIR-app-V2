import { LegalSection } from '../../layout/LegalPage'
import { PRIVACY_EMAIL as CONTACT_EMAIL } from '../contacts'

// Politique de confidentialité — texte français, version qui fait foi.
export default function FrBody() {
  return (
    <>

      <LegalSection title="1. À propos">
        <p>TiROiR est une application mobile de gestion d'inventaire personnel. Elle vous permet de photographier vos objets, de créer des fiches enrichies par l'IA, et de les retrouver facilement.</p>
        <p>Cette politique décrit comment nous collectons, utilisons et protégeons vos données personnelles conformément au Règlement Général sur la Protection des Données (RGPD) et à la législation française applicable.</p>
      </LegalSection>

      <LegalSection title="2. Données collectées">
        <p>Nous collectons uniquement les données nécessaires au bon fonctionnement du service :</p>
        <ul>
          <li>Adresse e-mail et mot de passe (authentification)</li>
          <li>Photos et images que vous téléversez</li>
          <li>Informations sur vos objets (titre, description, statut, emplacement, attributs)</li>
          <li>Données de navigation anonymisées (usage des fonctionnalités)</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Utilisation des données">
        <p>Vos données sont utilisées exclusivement pour :</p>
        <ul>
          <li>Fournir et améliorer les fonctionnalités de l'application</li>
          <li>Générer des descriptions d'objets via notre IA (traitement à la demande uniquement)</li>
          <li>Vous permettre de partager des sélections d'objets via des liens publics</li>
          <li>Vous envoyer des communications essentielles (sécurité, modifications des CGU)</li>
        </ul>
        <p><strong>Nous ne vendons jamais vos données à des tiers.</strong></p>
      </LegalSection>

      <LegalSection title="4. Stockage et sécurité">
        <p>Vos données sont stockées sur des serveurs sécurisés opérés par Supabase (Union Européenne). Les images sont chiffrées au repos et en transit. Les accès sont protégés par des politiques de sécurité au niveau des lignes (Row Level Security).</p>
        <p>Les liens de partage publics n'exposent que les informations que vous avez explicitement choisies de partager.</p>
      </LegalSection>

      <LegalSection title="5. Conservation des données">
        <p>Vos données sont conservées aussi longtemps que votre compte est actif. Vous pouvez demander la suppression complète de votre compte et de toutes vos données en nous contactant par e-mail.</p>
        <p>Les liens de partage expirés sont automatiquement supprimés après 90 jours.</p>
      </LegalSection>

      <LegalSection title="6. Vos droits (RGPD)">
        <p>Conformément au RGPD, vous disposez des droits suivants :</p>
        <ul>
          <li>Droit d'accès à vos données</li>
          <li>Droit de rectification</li>
          <li>Droit à l'effacement ("droit à l'oubli")</li>
          <li>Droit à la portabilité des données</li>
          <li>Droit d'opposition au traitement</li>
        </ul>
        <p>Pour exercer ces droits, contactez-nous à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </LegalSection>

      <LegalSection title="7. Cookies et traceurs">
        <p>L'application mobile n'utilise pas de cookies. La version web utilise uniquement des cookies techniques strictement nécessaires au fonctionnement de l'authentification. Aucun cookie publicitaire ou de tracking tiers n'est déposé.</p>
      </LegalSection>

      <LegalSection title="8. Services tiers">
        <p>Nous utilisons les services suivants :</p>
        <ul>
          <li>Supabase — base de données et authentification (UE)</li>
          <li>Anthropic Claude — analyse d'images et estimation de valeur (traitement à la demande uniquement)</li>
          <li>Google Gemini — retouche de photos et création de vignettes (traitement uniquement quand vous utilisez ces fonctions)</li>
          <li>Expo / React Native — framework mobile open source</li>
        </ul>
        <p>Chaque service est lié par un contrat de traitement des données conforme au RGPD.</p>
      </LegalSection>

      <LegalSection title="9. Vente sur d'autres plateformes (eBay, Nextdoor)">
        <p>Cette fonction est facultative : rien n'est transmis tant que vous ne l'utilisez pas.</p>
        <p><strong>eBay.</strong> Quand vous reliez votre compte eBay, eBay remet à TiROiR des jetons d'accès qui lui permettent de publier des annonces en votre nom. Nous ne recevons jamais votre mot de passe eBay. Nous conservons :</p>
        <ul>
          <li>ces jetons, chiffrés (AES-256) avant leur enregistrement, et leur date d'expiration ;</li>
          <li>les identifiants de vos politiques vendeur eBay (paiement, retour, livraison) ;</li>
          <li>la ville et le code postal d'expédition que vous indiquez ;</li>
          <li>l'historique de vos annonces : plateforme, format, prix, statut, lien, et le détail d'une éventuelle erreur renvoyée par eBay.</li>
        </ul>
        <p>Quand vous publiez, nous transmettons à eBay le titre, la description, l'état, les caractéristiques de l'objet (jamais son numéro de série, son prix d'achat ni son emplacement) et ses photos, par des liens valables 7 jours.</p>
        <p>Finalité : publier les annonces que vous demandez. Base légale : l'exécution du service que vous avez choisi d'utiliser (article 6.1.b du RGPD).</p>
        <p>Conservation : les jetons sont effacés dès que vous déliez votre compte eBay dans TiROiR, ou à la suppression de votre compte TiROiR. Vous pouvez aussi retirer cet accès depuis les paramètres de votre compte eBay. L'historique des annonces est supprimé avec la fiche de l'objet. Les annonces déjà publiées restent sur eBay, qui les traite selon sa propre politique de confidentialité.</p>
        <p><strong>Nextdoor.</strong> Le bouton « Partager sur Nextdoor » ouvre le site Nextdoor avec un texte pré-rempli (titre, prix, courte description, lien). TiROiR n'envoie rien à Nextdoor et ne reçoit aucune donnée de votre compte Nextdoor ; nous notons seulement que vous avez ouvert le partage.</p>
      </LegalSection>

      <LegalSection title="10. Messagerie, offres et ventes entre membres">
        <p>Quand vous écrivez à un vendeur ou lui faites une offre (fiche de vente, vente aux enchères), l'échange passe par la messagerie privée de TiROiR. Si vous n'avez pas de compte, nous vous demandons un pseudo et une adresse e-mail.</p>
        <ul>
          <li>Votre adresse e-mail n'est <strong>jamais montrée au vendeur</strong>, ni à aucun autre utilisateur : il ne voit que votre pseudo. Elle est chiffrée (AES-256) avant son enregistrement.</li>
          <li>Elle sert uniquement à confirmer qu'elle est bien la vôtre, à vous envoyer une copie de votre offre et à vous prévenir des réponses, par l'intermédiaire de notre prestataire d'envoi d'e-mails (Resend).</li>
          <li>Les messages sont chiffrés en base. Les e-mails de notification donnent le pseudo de l'autre partie, le titre de l'objet, le montant d'une offre et un lien, jamais le texte des messages.</li>
          <li>Nous gardons le montant des offres et leur suite (acceptée, refusée, contre-proposition), et une empreinte de l'adresse IP pour limiter les abus.</li>
          <li>Aux enchères, les participants voient le prénom et la photo de profil de chaque enchérisseur, et le montant de chaque enchère. Le vendeur est prévenu par e-mail des nouvelles enchères, un enchérisseur quand il est dépassé ; à la fin, le gagnant et le vendeur sont mis en relation dans la messagerie, et chacun reçoit un e-mail avec le pseudo de l'autre.</li>
        </ul>
        <p>Finalité : mettre en relation acheteur et vendeur. Base légale : l'exécution du service que vous demandez (article 6.1.b du RGPD) et, pour la lutte contre les abus, notre intérêt légitime (article 6.1.f).</p>
        <p>Conservation : une conversation, ses offres et l'adresse d'un invité sont supprimées 12 mois après le dernier message ; un message jamais confirmé, au bout de 30 jours. Chacun peut supprimer une conversation de sa messagerie à tout moment.</p>
        <p>Sauf paiement en ligne (section 10 bis), TiROiR n'intervient ni dans le paiement ni dans la remise de l'objet, qui se font directement entre l'acheteur et le vendeur.</p>
      </LegalSection>

      <LegalSection title="10 bis. Ventes payées en ligne">
        <p>Quand un vendeur a activé les paiements en ligne, l'acheteur peut payer sur TiROiR (voir les <a href="/conditions-ventes">conditions des ventes</a>). Le paiement est traité par <strong>Stripe</strong>, qui agit en responsable de traitement distinct pour les données de carte, la lutte contre la fraude et la vérification d'identité des vendeurs, selon sa propre politique de confidentialité. TiROiR ne voit jamais les numéros de carte ni l'IBAN.</p>
        <ul>
          <li><strong>Acheteur</strong> : nous conservons la commande (objet, montants, dates, étapes) et, pour un envoi postal, le nom et l'adresse de livraison saisis chez Stripe. Cette adresse n'est montrée qu'au vendeur de cette commande, et effacée 90 jours après la fin de la vente (versement ou remboursement).</li>
          <li><strong>Vendeur</strong> : Stripe recueille son identité, sa date de naissance, son adresse et ses coordonnées bancaires ; TiROiR ne conserve que l'identifiant de son compte Stripe et son état (actif ou non).</li>
          <li><strong>Problème signalé</strong> : le motif et le message de l'acheteur sont lus par TiROiR pour trancher, puis conservés avec la commande.</li>
          <li><strong>Déclaration fiscale (DAC7)</strong> : pour les vendeurs qui dépassent 30 ventes ou 2 000 € dans l'année, TiROiR obtient de Stripe ou demande nom, date de naissance, adresse, numéro fiscal et IBAN, et les transmet à l'administration fiscale française, qui peut les échanger avec les autres États de l'Union européenne.</li>
        </ul>
        <p>Finalités et bases légales : exécuter la vente et le paiement (article 6.1.b du RGPD) ; obligations légales comptables et fiscales (article 6.1.c) ; lutte contre la fraude (intérêt légitime, article 6.1.f).</p>
        <p>Conservation : les commandes et factures, 10 ans (obligation comptable) ; les données DAC7, 10 ans après l'année déclarée (article L102 AG du livre des procédures fiscales) ; l'adresse de livraison, 90 jours après la fin de la vente.</p>
      </LegalSection>

      <LegalSection title="10 ter. Ventes entre professionnels">
        <p>Un vendeur qui remplit sa fiche de facturation vend en professionnel, sur facture (voir les <a href="/conditions-ventes">conditions des ventes</a>). Seules des entreprises peuvent alors lui faire une offre, enchérir ou payer ; une offre sans compte n&apos;est pas possible.</p>
        <ul>
        <li><strong>Fiche de facturation du vendeur</strong> : raison sociale, adresse, pays, SIRET, numéro de TVA s&apos;il y en a un, régime de TVA et préfixe des factures.</li>
        <li><strong>Fiche entreprise de l&apos;acheteur</strong> : raison sociale, pays, SIRET ou numéro d&apos;immatriculation, numéro de TVA s&apos;il y en a un. Nous vérifions le format des numéros, nous ne consultons aucun registre.</li>
        <li>Ces informations figurent sur les factures et avoirs : celles du vendeur sont vues par l&apos;acheteur, celles de l&apos;acheteur par le vendeur, pour les ventes conclues entre eux seulement.</li>
        <li><strong>Compte bancaire de versement</strong> : il reste chez Stripe. Pour l&apos;afficher au vendeur dans « Mes ventes », nous relisons chez Stripe le nom de la banque et les 4 derniers chiffres de l&apos;IBAN, sans les enregistrer.</li>
        </ul>
        <p>Finalités et bases légales : réserver les ventes professionnelles aux entreprises et établir les factures (exécution du service, article 6.1.b du RGPD ; obligations comptables et fiscales, article 6.1.c).</p>
        <p>Conservation : les fiches, tant que le compte existe (vous pouvez les modifier à tout moment, et elles sont effacées avec le compte) ; les factures et avoirs qui les reprennent, 10 ans (obligation comptable).</p>
      </LegalSection>

      <LegalSection title="11. Mineurs">
        <p>TiROiR n'est pas destiné aux personnes de moins de 13 ans. Nous ne collectons pas sciemment de données personnelles concernant des enfants.</p>
      </LegalSection>

      <LegalSection title="12. Modifications">
        <p>Toute modification substantielle de cette politique vous sera notifiée par e-mail et dans l'application au moins 30 jours avant son entrée en vigueur.</p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>Pour toute question relative à cette politique ou à vos données personnelles :</p>
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
