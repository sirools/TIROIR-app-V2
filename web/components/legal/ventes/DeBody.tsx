import Link from 'next/link'
import { LegalSection } from '../../layout/LegalPage'
import { CONTACT_EMAIL, MEDIATOR, SUPPORT_EMAIL } from '../contacts'
import { SALES_TERMS } from './terms'

// Verkaufsbedingungen zwischen Mitgliedern — deutsche Übersetzung; maßgeblich ist der französische Text.
const T = SALES_TERMS

export default function DeBody() {
  return (
    <>
      <LegalSection title="1. Was Tiroir tut und was nicht">
        <p>
          Tiroir ermöglicht seinen Mitgliedern, ihre Gegenstände an andere Mitglieder zu verkaufen: zum
          angezeigten Preis, über Angebote oder per Auktion. Hat der Verkäufer es aktiviert, kann der Käufer
          online auf Tiroir bezahlen.
        </p>
        <p>
          <strong>Tiroir ist nicht der Verkäufer.</strong> Der Kaufvertrag kommt direkt zwischen Verkäufer
          und Käufer zustande. Tiroir ist ein Vermittler: Es bringt die Mitglieder zusammen, nimmt die
          Zahlung im Namen des Verkäufers entgegen, verwahrt sie bis zum Erhalt des Gegenstands und zahlt sie
          dann aus. Tiroir prüft weder die Gegenstände noch ihren Zustand oder ihre Echtheit und besitzt sie
          zu keinem Zeitpunkt.
        </p>
        <p>
          Diese Bedingungen ergänzen die{' '}
          <Link href="/cgu" legacyBehavior passHref><a>Allgemeinen Nutzungsbedingungen</a></Link>.
          Sie gelten für jeden online bezahlten Verkauf; indem du bezahlst oder Online-Zahlungen aktivierst,
          akzeptierst du sie.
        </p>
      </LegalSection>

      <LegalSection title="2. Zwei Arten von Verkäufen">
        <p>Auf Tiroir ist ein Verkauf entweder ein Verkauf <strong>unter Privatpersonen</strong> oder ein Verkauf <strong>zwischen Unternehmen</strong>. Das bestimmt der Verkäufer: Wer seine Rechnungsangaben („Meine Verkäufe“) ausgefüllt hat, verkauft gewerblich; ohne Angaben verkauft er privat. Die Verkaufsseite, die Auktionsseite und die Linkvorschau zeigen es an.</p>
        <p><strong>Unter Privatpersonen.</strong> Eine Privatperson verkauft ihre persönlichen Gegenstände ohne Rechnung an jedes Mitglied. Ein Gewerbetreibender (Händler, Handwerker, gewerbsmäßiger Wiederverkäufer) darf für seine Tätigkeit nicht privat verkaufen. Wichtig für den Käufer: Unter Privatpersonen gelten die Schutzvorschriften des Verbraucherrechts nicht. Insbesondere gibt es <strong>kein 14-tägiges Widerrufsrecht</strong> und keine gesetzliche Konformitätsgarantie. Es gilt das französische Zivilgesetzbuch: Der Verkäufer muss den beschriebenen Gegenstand übergeben und haftet für versteckte Mängel.</p>
        <p><strong>Zwischen Unternehmen, auf Rechnung.</strong> Der Verkäufer handelt für sein Unternehmen, und nur Unternehmen können ihm ein Angebot machen, bieten oder bezahlen: Der Käufer gibt in seinen Unternehmensangaben das Unternehmen an, für das er kauft (Firmenname, Land, SIRET oder Registernummer, USt-IdNr. falls vorhanden), oder nutzt seine eigenen Rechnungsangaben. Jeder online bezahlte Verkauf erzeugt eine Rechnung im Namen des Verkäufers an das kaufende Unternehmen, eine Erstattung eine Gutschrift. Auch zwischen Unternehmen gilt kein Verbraucherrecht: kein Widerrufsrecht; es gelten das französische Zivil- und Handelsgesetzbuch, einschließlich der Haftung für versteckte Mängel.</p>
        <p>In beiden Fällen bietet Tiroir einen eigenen Schutz: Die Zahlung bleibt bis zum Erhalt gesperrt (Abschnitt 6).</p>
      </LegalSection>

      <LegalSection title="3. Wer verkaufen und kaufen kann">
        <p>
          Um online zu bezahlen oder eine Zahlung zu erhalten, brauchst du ein Tiroir-Konto und musst
          volljährig sein. Um Zahlungen zu erhalten, eröffnet der Verkäufer über „Meine Verkäufe“ ein
          Zahlungskonto bei <strong>Stripe</strong>: Stripe prüft seine Identität und seine Bankverbindung
          nach eigenen Bedingungen (Stripe Connected Account Agreement). Tiroir hat niemals Zugriff auf
          Kartennummern oder die vollständige IBAN: „Meine Verkäufe“ zeigt nur die Bank und die letzten 4 Ziffern, von Stripe gelesen.
        </p>
        <p>
          „Bezahlen“ erscheint nur, wenn das Stripe-Konto des Verkäufers aktiv ist, bei einem Verkauf in Euro
          zwischen {T.minEuros} € und {T.maxEuros.toLocaleString('de-DE')} €. In allen anderen Fällen wird der
          Verkauf persönlich, direkt zwischen den Mitgliedern und ohne Beteiligung von Tiroir abgewickelt.
        </p>
        <p>Bei einem Verkauf zwischen Unternehmen muss der Käufer zusätzlich seine Unternehmensangaben (oder Rechnungsangaben) ausgefüllt haben. Tiroir prüft das Format der Nummern, nicht, ob das Unternehmen existiert: Mit dem Ausfüllen erklärt das Mitglied, für dieses Unternehmen zu handeln, und haftet für die Richtigkeit der Angaben.</p>
      </LegalSection>

      <LegalSection title="4. Preis, Versand und Provision">
        <ul>
          <li>
            <strong>Der Käufer zahlt</strong> den vereinbarten Preis (angezeigter Preis, angenommenes Angebot
            oder Höchstgebot), zuzüglich Versandkosten, wenn der Gegenstand per Post verschickt wird. Es
            werden keine Gebühren aufgeschlagen.
          </li>
          <li>
            <strong>Die Versandkosten</strong> legt der Verkäufer auf seiner Verkaufsseite fest; sie werden
            vor der Zahlung angezeigt. Sie stehen vollständig dem Verkäufer zu.
          </li>
          <li>
            <strong>Die Provision von Tiroir</strong> beträgt {T.feePercent} % des Preises inklusive aller
            Steuern und wird von dem Betrag einbehalten, den der Verkäufer erhält. Die Versandkosten zählen
            nicht dazu. Beispiel: Bei einem Verkauf für 3.000 € behält Tiroir 150 € ein und der Verkäufer
            erhält 2.850 €. Die Gebühren von Stripe trägt Tiroir aus seiner Provision. Der Verkäufer erhält
            eine Rechnung über die Provision.
          </li>
          <li>
            Wird der Verkauf erstattet, behält Tiroir <strong>keine Provision</strong>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Zahlung">
        <p>
          Bezahlt wird per Bankkarte (oder Apple Pay / Google Pay) auf einer sicheren Zahlungsseite von
          Stripe. Zahlungsfristen:
        </p>
        <ul>
          <li>
            nach einem angenommenen Angebot oder einer gewonnenen Auktion: <strong>{T.payHours} Stunden</strong>.
            Nach Ablauf dieser Frist reserviert das Angebot den Gegenstand nicht mehr; bei einer Auktion wird
            der Verkauf dem nächsten Mitglied über dem Mindestpreis angeboten, das ebenfalls {T.payHours} Stunden
            Zeit hat;
          </li>
          <li>zum angezeigten Preis („Jetzt kaufen“): Der Gegenstand wird für die Zahlung {T.fixedPayHours} Stunde reserviert.</li>
        </ul>
        <p>
          Sobald die Zahlung eingegangen ist, wird der Gegenstand als verkauft markiert, beide Mitglieder
          werden in ihren Nachrichten miteinander in Kontakt gebracht und erhalten eine E-Mail. Bei einem
          Versand erhält der Verkäufer die vom Käufer angegebene Lieferadresse.
        </p>
      </LegalSection>

      <LegalSection title="6. Übergabe, Erhalt und Auszahlung an den Verkäufer">
        <ul>
          <li>
            <strong>Persönliche Übergabe</strong>: Beide Mitglieder vereinbaren in ihren Nachrichten ein
            Treffen. Der Verkäufer hat {T.handDays} Tage Zeit, den Gegenstand zu übergeben.
          </li>
          <li>
            <strong>Per Post</strong>: Der Verkäufer verschickt den Gegenstand innerhalb von {T.shipDays} Tagen,
            gut verpackt, vorzugsweise mit Sendungsverfolgung.
          </li>
          <li>
            Der Verkäufer gibt auf der Bestellseite an, dass er den Gegenstand übergeben oder verschickt hat.
            Tut er dies nicht innerhalb der Frist, wird der Käufer automatisch erstattet.
          </li>
          <li>
            <strong>Die Zahlung wird von Stripe</strong> im Namen des Verkäufers verwahrt, bis der Käufer
            „Ich habe den Gegenstand erhalten“ bestätigt. Ohne Bestätigung und ohne gemeldetes Problem wird
            sie {T.releaseDays} Tage nach der Übergabe oder dem Versand ausgezahlt. Die Auszahlung geht dann
            nach dem Zeitplan von Stripe auf dem Bankkonto des Verkäufers ein.
          </li>
          <li>
            Der Käufer bestätigt den Erhalt erst, nachdem er den Gegenstand geprüft hat: Nach der Bestätigung
            wird der Verkäufer bezahlt und Tiroir kann die Zahlung nicht mehr sperren.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Erstattungen und Probleme">
        <ul>
          <li>
            <strong>Der Verkäufer kann dem Käufer erstatten</strong>, über die Bestellseite, solange er noch
            nicht ausgezahlt wurde (Gegenstand nicht auffindbar, beschädigt, Einigung zwischen beiden). Die
            Erstattung ist vollständig: Preis und Versand.
          </li>
          <li>
            <strong>Der Käufer kann ein Problem melden</strong> (Gegenstand nicht erhalten oder nicht wie
            beschrieben), bevor an den Verkäufer ausgezahlt wird. Die Zahlung bleibt dann gesperrt. Tiroir
            prüft die ausgetauschten Nachrichten und die von beiden vorgelegten Nachweise und entscheidet:
            Auszahlung an den Verkäufer oder Erstattung an den Käufer. Tiroir antwortet per E-Mail,
            grundsätzlich innerhalb von 7 Tagen.
          </li>
          <li>
            Eine Erstattung geht auf das verwendete Zahlungsmittel zurück, in der Regel innerhalb von 5 bis 10
            Tagen, je nach Bank. Der erhaltene Gegenstand ist dann auf Verlangen des Verkäufers an ihn
            zurückzugeben, auf dessen Kosten, außer bei Verschulden des Käufers.
          </li>
          <li>
            Wenn der Käufer die Zahlung bei seiner Bank anfechtet, wird die Auszahlung bis zum Abschluss des
            Verfahrens ausgesetzt. Eine missbräuchliche Anfechtung kann zur Schließung des Kontos führen.
          </li>
          <li>
            Die Entscheidung von Tiroir nimmt niemandem das Recht, die Gerichte anzurufen. Nach der Auszahlung
            wird eine Meinungsverschiedenheit über den Gegenstand direkt zwischen Verkäufer und Käufer
            geklärt.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Was auf Tiroir nicht verkauft wird">
        <p>
          Der Verkäufer verpflichtet sich, den Gegenstand ehrlich zu beschreiben (Zustand, Mängel, echte
          Fotos) und dessen Eigentümer zu sein. Verboten sind insbesondere: Fälschungen und Kopien, gestohlene
          Gegenstände, Waffen und Munition, Drogen und Arzneimittel, Tiere, Tabak- und Vape-Produkte,
          Alkohol, Gegenstände aus geschützten Arten (Elfenbein …), Gegenstände mit hasserfülltem Charakter,
          Inhalte für Erwachsene, Fahrkarten, über ihrem Preis weiterverkaufte Veranstaltungstickets,
          Bankkarten, Konten oder personenbezogene Daten sowie alles, dessen Verkauf gesetzlich verboten ist.
        </p>
        <p>
          Tiroir kann bei Betrug, verbotenen Gegenständen oder schweren Verstößen einen Verkauf entfernen,
          eine Zahlung sperren oder ein Konto schließen, nachdem es das Mitglied über die Gründe informiert
          hat, außer in dringenden Fällen. Um einen Verkauf zu melden:{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </LegalSection>

      <LegalSection title="9. Wie Verkäufe dargestellt werden">
        <p>
          Tiroir ordnet Verkäufe nicht in einem Ranking und verkauft keine Hervorhebungen: Ein Verkauf ist für
          die Personen sichtbar, denen der Verkäufer seinen Link schickt. Angebote erscheinen in der
          Reihenfolge ihres Eingangs, Gebote nach Betrag und bei gleichem Betrag in der Reihenfolge ihres
          Eingangs. Tiroir ist nicht kapitalmäßig mit den Verkäufern verbunden und wird ausschließlich durch
          die Provision aus Abschnitt 4 vergütet. Es gibt auf Tiroir keine Kundenbewertungen.
        </p>
      </LegalSection>

      <LegalSection title="10. Steuerliche Pflichten der Verkäufer">
        <p>
          Einkünfte aus Online-Verkäufen müssen je nach Fall angegeben werden. Der gelegentliche Verkauf
          eigener gebrauchter Gegenstände ist in der Regel nicht steuerpflichtig: Der Veräußerungsgewinn bei
          einem beweglichen Gegenstand, der für {T.taxExemptEuros.toLocaleString('de-DE')} € oder weniger
          verkauft wird, ist steuerfrei (Artikel 150 UA des französischen code général des impôts). Das gilt
          nicht für An- und Weiterverkauf als Tätigkeit und nicht für den Verkauf von Edelmetallen, Schmuck,
          Kunstwerken, Sammlerstücken oder Antiquitäten, für die eigene Regeln gelten.
        </p>
        <p>
          Mehr dazu:{' '}
          <a href="https://www.impots.gouv.fr" target="_blank" rel="noopener noreferrer">impots.gouv.fr</a>
          {' '}und{' '}
          <a href="https://www.urssaf.fr/accueil/particulier.html" target="_blank" rel="noopener noreferrer">urssaf.fr</a>.
          Diese Informationen werden dem Verkäufer bei jedem Verkauf in Erinnerung gerufen (Artikel 242 bis
          des französischen code général des impôts).
        </p>
        <p>
          <strong>DAC7-Meldung.</strong> Wie jede Plattform muss Tiroir der Steuerverwaltung jährlich die
          Verkäufer melden, die im Jahr mindestens {T.dac7Sales} Verkäufe oder mehr als{' '}
          {T.dac7Euros.toLocaleString('de-DE')} € Umsatz erzielt haben (Artikel 1649 ter A des französischen code
          général des impôts, EU-Richtlinie „DAC7“). Dafür erhält Tiroir von Stripe oder erfragt beim
          Verkäufer dessen Namen, Geburtsdatum, Adresse, Steuernummer und IBAN. Tiroir schickt jedem
          betroffenen Verkäufer vor dem 31. Januar eine Übersicht seiner Verkäufe und Provisionen des
          Vorjahres, die auch an die Verwaltung übermittelt wird.
        </p>
        <p><strong>Gewerblicher Verkäufer.</strong> Seine Verkäufe gehören zu seiner Tätigkeit und werden mit ihr erklärt. Mit dem Ausfüllen seiner Rechnungsangaben beauftragt er Tiroir, in seinem Namen und für seine Rechnung die Rechnungen und Gutschriften seiner online bezahlten Verkäufe lückenlos nummeriert auszustellen; er bleibt verantwortlich für ihren Inhalt, für die gewählte Umsatzsteuerregelung (Kleinunternehmer, Umsatzsteuer, Differenzbesteuerung) und für die Zahlung etwaiger Umsatzsteuer.</p>
      </LegalSection>

      <LegalSection title="11. Personenbezogene Daten">
        <p>
          Bei einem online bezahlten Verkauf sieht jeder den Nutzernamen des anderen; bei einem Versand erhält
          der Verkäufer außerdem den Namen und die Lieferadresse des Käufers, nur für diesen Verkauf. Stripe
          verarbeitet die Zahlungs- und Identitätsdaten als eigenständiger Verantwortlicher. Die Einzelheiten
          und die Speicherfristen stehen in der{' '}
          <Link href="/privacy" legacyBehavior passHref><a>Datenschutzerklärung</a></Link>.
        </p>
      </LegalSection>

      <LegalSection title="12. Haftung">
        <p>
          Tiroir haftet für seinen Dienst: die Entgegennahme, Verwahrung und Auszahlung der Zahlung wie hier
          beschrieben. Es haftet nicht für den Gegenstand, seine Beschreibung, seine Vertragsmäßigkeit, seine
          Übergabe oder für Zusagen zwischen Mitgliedern; diese liegen beim Verkäufer und beim Käufer. Für
          den Transport ist der Verkäufer bis zur Zustellung verantwortlich.
        </p>
      </LegalSection>

      <LegalSection title="13. Beschwerden und Schlichtung">
        <p>
          Für Beschwerden zum Dienst von Tiroir:{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Wenn dich die Antwort nicht zufriedenstellt,
          kannst du kostenlos eine Verbraucherschlichtungsstelle anrufen
          {MEDIATOR ? <>: {MEDIATOR.name}, <a href={MEDIATOR.url} target="_blank" rel="noopener noreferrer">{MEDIATOR.url.replace(/^https?:\/\//, '')}</a>.</> : '.'}
        </p>
        <p>Die Verbraucherschlichtung ist Verbrauchern vorbehalten: Sie gilt nicht für Verkäufe zwischen Unternehmen, bei denen ein Streit gütlich mit Tiroir und danach vor den zuständigen Gerichten beigelegt wird.</p>
      </LegalSection>

      <LegalSection title="14. Änderungen und anwendbares Recht">
        <p>
          Tiroir kann diese Bedingungen ändern; wesentliche Änderungen werden mindestens 30 Tage im Voraus
          angekündigt. Ein laufender Verkauf unterliegt weiterhin den zum Zeitpunkt der Zahlung geltenden
          Bedingungen. Diese Bedingungen unterliegen französischem Recht, vorbehaltlich der
          Schutzvorschriften des Wohnsitzlandes des Verbrauchers.
        </p>
      </LegalSection>

      <LegalSection title="Kontakt">
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
