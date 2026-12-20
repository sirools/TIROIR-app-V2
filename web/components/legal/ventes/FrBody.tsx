import Link from 'next/link'
import { LegalSection } from '../../layout/LegalPage'
import { CONTACT_EMAIL, MEDIATOR, SUPPORT_EMAIL } from '../contacts'
import { SALES_TERMS } from './terms'

// Conditions des ventes entre membres (place de marché) — texte français,
// version qui fait foi. Chiffres tirés de ./terms (le code les applique).
// Tutoiement : texte commun aux particuliers (offre gratuite) ; les passages
// propres aux vendeurs professionnels gardent la même voix pour rester lisibles d'un bloc.
const T = SALES_TERMS

export default function FrBody() {
  return (
    <>
      <LegalSection title="1. Ce que fait Tiroir, et ce qu'il ne fait pas">
        <p>
          Tiroir permet à ses membres de vendre leurs objets à d&apos;autres membres : prix affiché, offres,
          enchères. Quand le vendeur l&apos;a activé, l&apos;acheteur peut payer en ligne, sur Tiroir.
        </p>
        <p>
          <strong>Tiroir n&apos;est pas le vendeur.</strong> Le contrat de vente est conclu directement entre
          le vendeur et l&apos;acheteur. Tiroir est un intermédiaire : il met en relation, encaisse le paiement
          pour le compte du vendeur, le conserve jusqu&apos;à la réception, puis le reverse. Tiroir ne
          vérifie pas les objets, leur état ni leur authenticité, et ne les possède à aucun moment.
        </p>
        <p>
          Ces conditions complètent les{' '}
          <Link href="/cgu" legacyBehavior passHref><a>conditions générales d&apos;utilisation</a></Link>.
          Elles s&apos;appliquent à chaque vente payée en ligne ; en payant ou en activant les paiements
          en ligne, tu les acceptes.
        </p>
      </LegalSection>

      <LegalSection title="2. Deux sortes de ventes">
        <p>Sur Tiroir, une vente est soit <strong>entre particuliers</strong>, soit <strong>entre professionnels</strong>. C&apos;est le vendeur qui la détermine : un vendeur qui a rempli sa fiche de facturation (« Mes ventes ») vend en professionnel ; sans fiche, il vend en particulier. La fiche de vente, la page d&apos;enchère et l&apos;aperçu du lien l&apos;indiquent.</p>
        <p><strong>Entre particuliers.</strong> Un particulier vend ses objets personnels, sans facture, à tout membre. Un professionnel (commerçant, artisan, revendeur habituel) ne peut pas vendre en particulier pour son activité. Conséquence importante pour l&apos;acheteur : entre particuliers, les règles protectrices du droit de la consommation ne s&apos;appliquent pas. En particulier, il n&apos;y a <strong>pas de droit de rétractation de 14 jours</strong> ni de garantie légale de conformité. Le Code civil s&apos;applique : le vendeur doit remettre l&apos;objet décrit et répond des vices cachés.</p>
        <p><strong>Entre professionnels, sur facture.</strong> Le vendeur agit pour son entreprise, et seules des entreprises peuvent lui faire une offre, enchérir ou payer : l&apos;acheteur déclare l&apos;entreprise pour laquelle il achète (raison sociale, pays, SIRET ou numéro d&apos;immatriculation, TVA s&apos;il y en a une) dans sa fiche entreprise, ou utilise sa propre fiche de facturation. Chaque vente payée en ligne donne lieu à une facture au nom du vendeur, adressée à l&apos;entreprise qui achète, et un remboursement à un avoir. Entre professionnels, le droit de la consommation ne s&apos;applique pas non plus : pas de droit de rétractation ; le Code civil et le Code de commerce s&apos;appliquent, dont la garantie des vices cachés.</p>
        <p>Dans les deux cas, Tiroir ajoute sa propre protection : le paiement reste bloqué jusqu&apos;à la réception (section 6).</p>
      </LegalSection>

      <LegalSection title="3. Qui peut vendre et acheter">
        <p>
          Pour payer ou recevoir un paiement en ligne, il faut un compte Tiroir et être majeur. Pour recevoir
          des paiements, le vendeur ouvre un compte de paiement auprès de <strong>Stripe</strong>, depuis
          « Mes ventes » : Stripe vérifie son identité et ses coordonnées bancaires, selon ses propres
          conditions (accord de compte connecté Stripe). Tiroir n&apos;a jamais accès aux numéros de carte ni
          à l&apos;IBAN complet : « Mes ventes » n&apos;en affiche que la banque et les 4 derniers chiffres, relus chez Stripe.
        </p>
        <p>
          « Payer » n&apos;apparaît que si le compte Stripe du vendeur est actif, pour une vente en euros
          entre {T.minEuros} € et {T.maxEuros.toLocaleString('fr-FR')} €. En dehors de ces cas, la vente se règle en
          main propre, directement entre membres, sans intervention de Tiroir.
        </p>
        <p>Dans une vente entre professionnels, l&apos;acheteur doit en plus avoir rempli sa fiche entreprise (ou sa fiche de facturation). Tiroir vérifie le format des numéros, pas l&apos;existence de l&apos;entreprise : en remplissant sa fiche, le membre déclare agir pour cette entreprise et répond de l&apos;exactitude de ces informations.</p>
      </LegalSection>

      <LegalSection title="4. Prix, port et commission">
        <ul>
          <li>
            <strong>L&apos;acheteur paie</strong> le prix convenu (prix affiché, offre acceptée ou enchère
            gagnante), plus le port si l&apos;objet est envoyé par la poste. Aucun frais n&apos;est ajouté.
          </li>
          <li>
            <strong>Le port</strong> est fixé par le vendeur sur sa fiche de vente et affiché avant le
            paiement. Il revient entièrement au vendeur.
          </li>
          <li>
            <strong>La commission de Tiroir</strong> est de {T.feePercent} % du prix, toutes taxes comprises,
            retenue sur ce que reçoit le vendeur. Le port n&apos;y entre pas. Exemple : pour une vente à
            3 000 €, Tiroir retient 150 € et le vendeur reçoit 2 850 €. Les frais de Stripe sont payés par
            Tiroir sur sa commission. Une facture de commission est envoyée au vendeur.
          </li>
          <li>
            Si la vente est remboursée, Tiroir ne garde <strong>aucune commission</strong>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Paiement">
        <p>
          Le paiement se fait par carte bancaire (ou Apple Pay / Google Pay) sur une page de paiement
          sécurisée de Stripe. Délais pour payer :
        </p>
        <ul>
          <li>
            après une offre acceptée ou une enchère gagnée : <strong>{T.payHours} heures</strong>. Passé ce délai,
            l&apos;offre ne réserve plus l&apos;objet ; pour une enchère, la vente est proposée au membre
            suivant au-dessus du prix de réserve, qui a lui aussi {T.payHours} heures ;
          </li>
          <li>au prix affiché (« Acheter maintenant ») : l&apos;objet est réservé {T.fixedPayHours} heure le temps de payer.</li>
        </ul>
        <p>
          Une fois le paiement reçu, l&apos;objet est marqué vendu, les deux membres sont mis en relation dans
          leurs messages et reçoivent un e-mail. Pour un envoi, le vendeur reçoit l&apos;adresse de
          livraison saisie par l&apos;acheteur.
        </p>
      </LegalSection>

      <LegalSection title="6. Remise, réception et versement au vendeur">
        <ul>
          <li>
            <strong>En main propre</strong> : les deux membres conviennent d&apos;un rendez-vous dans leurs
            messages. Le vendeur a {T.handDays} jours pour remettre l&apos;objet.
          </li>
          <li>
            <strong>Par la poste</strong> : le vendeur envoie l&apos;objet sous {T.shipDays} jours, bien emballé,
            de préférence avec un suivi.
          </li>
          <li>
            Le vendeur indique sur la page de la commande qu&apos;il a remis ou envoyé l&apos;objet.
            S&apos;il ne le fait pas dans le délai, l&apos;acheteur est remboursé automatiquement.
          </li>
          <li>
            <strong>Le paiement est conservé par Stripe</strong>, pour le compte du vendeur, jusqu&apos;à ce
            que l&apos;acheteur confirme « J&apos;ai bien reçu l&apos;objet ». Sans confirmation ni problème
            signalé, il est versé {T.releaseDays} jours après la remise ou l&apos;envoi. Le versement
            arrive ensuite sur le compte bancaire du vendeur selon le calendrier de Stripe.
          </li>
          <li>
            L&apos;acheteur ne confirme la réception qu&apos;après avoir vérifié l&apos;objet : une fois
            confirmée, le vendeur est payé et Tiroir ne peut plus bloquer le paiement.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Remboursements et problèmes">
        <ul>
          <li>
            <strong>Le vendeur peut rembourser l&apos;acheteur</strong> depuis la page de la commande, tant
            qu&apos;il n&apos;a pas été payé (objet introuvable, abîmé, accord entre les deux). Le
            remboursement est intégral : prix et port.
          </li>
          <li>
            <strong>L&apos;acheteur peut signaler un problème</strong> (objet pas reçu, ou ne correspondant
            pas à l&apos;annonce) avant le versement au vendeur. Le paiement reste alors bloqué. Tiroir
            examine les messages échangés, les éléments fournis par chacun, et décide : verser au vendeur ou
            rembourser l&apos;acheteur. Tiroir répond
            par e-mail, en principe sous 7 jours.
          </li>
          <li>
            Un remboursement revient sur le moyen de paiement utilisé, en général sous 5 à 10 jours selon la
            banque. L&apos;objet reçu doit alors être rendu au vendeur si celui-ci le demande, à ses frais
            sauf faute de l&apos;acheteur.
          </li>
          <li>
            Si l&apos;acheteur conteste le paiement auprès de sa banque, le versement est suspendu jusqu&apos;à
            l&apos;issue de la contestation. Une contestation abusive peut entraîner la fermeture du compte.
          </li>
          <li>
            La décision de Tiroir ne prive personne du droit de saisir la justice. Après le versement,
            un désaccord sur l&apos;objet se règle directement entre vendeur et acheteur.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Ce qu'on ne vend pas sur Tiroir">
        <p>
          Le vendeur s&apos;engage à décrire l&apos;objet honnêtement (état, défauts, photos réelles) et à en
          être propriétaire. Sont interdits notamment : contrefaçons et copies, objets volés, armes et
          munitions, drogues et médicaments, animaux, produits du tabac et de vapotage, alcool, objets
          contenant des espèces protégées (ivoire…), objets à caractère haineux, contenus pour adultes,
          titres de transport, billets d&apos;événements revendus au-dessus de leur prix, cartes bancaires,
          comptes ou données personnelles, et tout ce dont la vente est interdite par la loi.
        </p>
        <p>
          Tiroir peut retirer une vente, bloquer un paiement ou fermer un compte en cas de fraude, d&apos;objet
          interdit ou de manquement grave, après avoir informé le membre des raisons, sauf urgence. Pour
          signaler une vente : <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="9. Comment les ventes sont présentées">
        <p>
          Tiroir ne classe pas les ventes et ne vend aucune mise en avant : une vente est visible par les
          personnes à qui le vendeur envoie son lien. Les offres apparaissent par ordre d&apos;arrivée ; les
          enchères par montant, puis par ordre d&apos;arrivée à montant égal. Tiroir n&apos;a aucun lien
          capitalistique avec les vendeurs et n&apos;est rémunéré que par la commission de la section 4. Il
          n&apos;y a pas d&apos;avis de clients sur Tiroir.
        </p>
      </LegalSection>

      <LegalSection title="10. Obligations fiscales des vendeurs">
        <p>
          Les revenus tirés de ventes en ligne doivent, selon les cas, être déclarés. La vente
          occasionnelle de ses propres objets d&apos;occasion n&apos;est en général pas imposable : la
          plus-value sur un meuble vendu {T.taxExemptEuros.toLocaleString('fr-FR')} € ou moins est exonérée
          (article 150 UA du code général des impôts). Ce n&apos;est pas le cas d&apos;une activité
          d&apos;achat-revente, ni de la vente de métaux précieux, bijoux, objets d&apos;art, de collection
          ou d&apos;antiquité, qui ont leurs propres règles.
        </p>
        <p>
          Pour en savoir plus :{' '}
          <a href="https://www.impots.gouv.fr" target="_blank" rel="noopener noreferrer">impots.gouv.fr</a>
          {' '}et{' '}
          <a href="https://www.urssaf.fr/accueil/particulier.html" target="_blank" rel="noopener noreferrer">urssaf.fr</a>.
          Ces informations sont rappelées au vendeur à chaque vente (article 242 bis du code général des
          impôts).
        </p>
        <p>
          <strong>Déclaration DAC7.</strong> Comme toute plateforme, Tiroir doit déclarer chaque année à
          l&apos;administration fiscale les vendeurs ayant réalisé au moins {T.dac7Sales} ventes ou plus de{' '}
          {T.dac7Euros.toLocaleString('fr-FR')} € de ventes dans l&apos;année (article 1649 ter A du code général des
          impôts, directive européenne « DAC7 »). Pour cela, Tiroir obtient de Stripe, ou demande au vendeur,
          son nom, sa date de naissance, son adresse, son numéro fiscal et son IBAN. Tiroir envoie à
          chaque vendeur concerné, avant le 31 janvier, un récapitulatif de ses ventes et commissions de
          l&apos;année écoulée, qui est aussi transmis à l&apos;administration.
        </p>
        <p><strong>Vendeur professionnel.</strong> Ses ventes relèvent de son activité et se déclarent avec elle. En remplissant sa fiche de facturation, il donne mandat à Tiroir d&apos;émettre en son nom et pour son compte les factures et avoirs de ses ventes payées en ligne, avec une numérotation continue ; il reste responsable de leur contenu, du régime de TVA qu&apos;il a choisi (franchise, TVA, régime de la marge) et du paiement de la TVA éventuelle.</p>
      </LegalSection>

      <LegalSection title="11. Données personnelles">
        <p>
          Pour une vente payée en ligne, chacun voit le pseudo de l&apos;autre ; en cas d&apos;envoi, le
          vendeur reçoit aussi le nom et l&apos;adresse de livraison de l&apos;acheteur, pour cette vente
          seulement. Stripe traite les données de paiement et
          d&apos;identité en tant que responsable distinct. Le détail, et les durées de conservation, sont dans
          la{' '}
          <Link href="/privacy" legacyBehavior passHref><a>politique de confidentialité</a></Link>.
        </p>
      </LegalSection>

      <LegalSection title="12. Responsabilité">
        <p>
          Tiroir répond de son service : l&apos;encaissement, la conservation et le versement du paiement
          comme décrit ici. Il ne répond pas de l&apos;objet, de sa description, de sa conformité, de sa
          remise ni des engagements pris entre membres, qui relèvent du vendeur et de l&apos;acheteur. Le
          transport est sous la responsabilité du vendeur jusqu&apos;à la livraison.
        </p>
      </LegalSection>

      <LegalSection title="13. Réclamations et médiation">
        <p>
          Pour toute réclamation sur le service de Tiroir :{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Si la réponse ne te convient pas, tu peux
          recourir gratuitement à un médiateur de la consommation
          {MEDIATOR ? <> : {MEDIATOR.name}, <a href={MEDIATOR.url} target="_blank" rel="noopener noreferrer">{MEDIATOR.url.replace(/^https?:\/\//, '')}</a>.</> : '.'}
        </p>
        <p>La médiation de la consommation est réservée aux consommateurs : elle ne s&apos;applique pas aux ventes entre professionnels, pour lesquelles un différend se règle à l&apos;amiable avec Tiroir, puis devant les tribunaux compétents.</p>
      </LegalSection>

      <LegalSection title="14. Modifications et droit applicable">
        <p>
          Tiroir peut modifier ces conditions ; les changements importants sont annoncés au moins 30 jours
          avant. Une vente en cours reste régie par les conditions en vigueur au moment du paiement. Ces
          conditions sont régies par le droit français, sous réserve des règles protectrices du pays de
          résidence du consommateur.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
