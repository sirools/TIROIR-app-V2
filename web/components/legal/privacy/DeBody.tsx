import { LegalSection } from '../../layout/LegalPage'
import { PRIVACY_EMAIL as CONTACT_EMAIL } from '../contacts'

// Politique de confidentialité — traduction allemande (la version française fait foi).
export default function DeBody() {
  return (
    <>
      <LegalSection title="1. Über TiROiR">
        <p>TiROiR ist eine mobile App zur Verwaltung des persönlichen Inventars. Sie ermöglicht es Ihnen, Ihre Gegenstände zu fotografieren, KI-gestützte Einträge zu erstellen und sie leicht wiederzufinden.</p>
        <p>Diese Erklärung beschreibt, wie wir Ihre personenbezogenen Daten gemäß der Datenschutz-Grundverordnung (DSGVO) und dem anwendbaren französischen Recht erheben, verwenden und schützen.</p>
      </LegalSection>

      <LegalSection title="2. Erhobene Daten">
        <p>Wir erheben nur die Daten, die für das ordnungsgemäße Funktionieren des Dienstes erforderlich sind:</p>
        <ul>
          <li>E-Mail-Adresse und Passwort (Authentifizierung)</li>
          <li>Fotos und Bilder, die Sie hochladen</li>
          <li>Informationen zu Ihren Gegenständen (Titel, Beschreibung, Status, Standort, Merkmale)</li>
          <li>Anonymisierte Nutzungsdaten (Nutzung der Funktionen)</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Verwendung der Daten">
        <p>Ihre Daten werden ausschließlich verwendet, um:</p>
        <ul>
          <li>die Funktionen der App bereitzustellen und zu verbessern</li>
          <li>mithilfe unserer KI Beschreibungen von Gegenständen zu erstellen (Verarbeitung nur auf Anfrage)</li>
          <li>Ihnen das Teilen von Auswahlen von Gegenständen über öffentliche Links zu ermöglichen</li>
          <li>Ihnen wesentliche Mitteilungen zu senden (Sicherheit, Änderungen der Nutzungsbedingungen)</li>
        </ul>
        <p><strong>Wir verkaufen Ihre Daten niemals an Dritte.</strong></p>
      </LegalSection>

      <LegalSection title="4. Speicherung und Sicherheit">
        <p>Ihre Daten werden auf sicheren Servern gespeichert, die von Supabase (Europäische Union) betrieben werden. Bilder werden im Ruhezustand und bei der Übertragung verschlüsselt. Der Zugriff ist durch Sicherheitsrichtlinien auf Zeilenebene (Row Level Security) geschützt.</p>
        <p>Öffentliche Freigabelinks zeigen nur die Informationen, die Sie ausdrücklich zum Teilen ausgewählt haben.</p>
      </LegalSection>

      <LegalSection title="5. Speicherdauer">
        <p>Ihre Daten werden so lange aufbewahrt, wie Ihr Konto aktiv ist. Sie können die vollständige Löschung Ihres Kontos und aller Ihrer Daten beantragen, indem Sie uns per E-Mail kontaktieren.</p>
        <p>Abgelaufene Freigabelinks werden nach 90 Tagen automatisch gelöscht.</p>
      </LegalSection>

      <LegalSection title="6. Ihre Rechte (DSGVO)">
        <p>Gemäß der DSGVO haben Sie folgende Rechte:</p>
        <ul>
          <li>Recht auf Auskunft über Ihre Daten</li>
          <li>Recht auf Berichtigung</li>
          <li>Recht auf Löschung (&bdquo;Recht auf Vergessenwerden&ldquo;)</li>
          <li>Recht auf Datenübertragbarkeit</li>
          <li>Recht auf Widerspruch gegen die Verarbeitung</li>
        </ul>
        <p>Um diese Rechte auszuüben, kontaktieren Sie uns unter <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </LegalSection>

      <LegalSection title="7. Cookies und Tracker">
        <p>Die mobile App verwendet keine Cookies. Die Webversion verwendet ausschließlich technische Cookies, die für die Funktion der Authentifizierung unbedingt erforderlich sind. Es werden keine Werbe- oder Tracking-Cookies von Drittanbietern gesetzt.</p>
      </LegalSection>

      <LegalSection title="8. Dienste von Drittanbietern">
        <p>Wir nutzen folgende Dienste:</p>
        <ul>
          <li>Supabase — Datenbank und Authentifizierung (EU)</li>
          <li>Anthropic Claude — Bildanalyse und Wertschätzung (Verarbeitung nur auf Anfrage)</li>
          <li>Google Gemini — Fotoretusche und Erstellung von Vorschaubildern (Verarbeitung nur, wenn Sie diese Funktionen nutzen)</li>
          <li>Expo / React Native — Open-Source-Framework für mobile Apps</li>
        </ul>
        <p>Jeder Dienst ist durch einen DSGVO-konformen Auftragsverarbeitungsvertrag gebunden.</p>
      </LegalSection>

      <LegalSection title="9. Verkauf auf anderen Plattformen (eBay, Nextdoor)">
        <p>Diese Funktion ist freiwillig: Es wird nichts übermittelt, solange Sie sie nicht nutzen.</p>
        <p><strong>eBay.</strong> Wenn Sie Ihr eBay-Konto verknüpfen, übergibt eBay TiROiR Zugriffstoken, mit denen Angebote in Ihrem Namen veröffentlicht werden können. Ihr eBay-Passwort erhalten wir nie. Wir speichern:</p>
        <ul>
          <li>diese Token, vor dem Speichern verschlüsselt (AES-256), und ihr Ablaufdatum;</li>
          <li>die Kennungen Ihrer eBay-Verkäuferrichtlinien (Zahlung, Rücknahme, Versand);</li>
          <li>den Versandort und die Postleitzahl, die Sie angeben;</li>
          <li>den Verlauf Ihrer Angebote: Plattform, Format, Preis, Status, Link und die Einzelheiten eines etwaigen von eBay gemeldeten Fehlers.</li>
        </ul>
        <p>Wenn Sie veröffentlichen, übermitteln wir eBay Titel, Beschreibung, Zustand, Merkmale des Gegenstands (nie seine Seriennummer, seinen Kaufpreis oder seinen Standort) und seine Fotos, über Links, die 7 Tage gültig sind.</p>
        <p>Zweck: Veröffentlichung der von Ihnen gewünschten Angebote. Rechtsgrundlage: Erfüllung des Dienstes, den Sie nutzen möchten (Art. 6 Abs. 1 lit. b DSGVO).</p>
        <p>Speicherdauer: Die Token werden gelöscht, sobald Sie Ihr eBay-Konto in TiROiR trennen oder Ihr TiROiR-Konto löschen. Sie können diesen Zugriff auch in den Einstellungen Ihres eBay-Kontos widerrufen. Der Angebotsverlauf wird zusammen mit dem Datenblatt des Gegenstands gelöscht. Bereits veröffentlichte Angebote bleiben auf eBay, das sie nach seiner eigenen Datenschutzerklärung verarbeitet.</p>
        <p><strong>Nextdoor.</strong> Die Schaltfläche „Auf Nextdoor teilen“ öffnet die Nextdoor-Website mit einem vorausgefüllten Text (Titel, Preis, kurze Beschreibung, Link). TiROiR sendet nichts an Nextdoor und erhält keine Daten aus Ihrem Nextdoor-Konto; wir vermerken nur, dass Sie das Teilen geöffnet haben.</p>
      </LegalSection>

      <LegalSection title="10. Nachrichten, Angebote und Verkäufe zwischen Mitgliedern">
        <p>Wenn Sie einer verkaufenden Person schreiben oder ihr ein Angebot machen (Verkaufsseite, Auktion), läuft der Austausch über die privaten Nachrichten von TiROiR. Ohne Konto fragen wir nach einem Nutzernamen und einer E-Mail-Adresse.</p>
        <ul>
          <li>Ihre E-Mail-Adresse wird der verkaufenden Person <strong>nie angezeigt</strong>, auch keiner anderen Person: Sichtbar ist nur Ihr Nutzername. Sie wird vor dem Speichern verschlüsselt (AES-256).</li>
          <li>Sie dient nur dazu, zu bestätigen, dass sie Ihnen gehört, Ihnen eine Kopie Ihres Angebots zu senden und Sie über Antworten zu informieren, über unseren E-Mail-Versanddienst (Resend).</li>
          <li>Nachrichten werden verschlüsselt gespeichert. Benachrichtigungs-E-Mails nennen den Nutzernamen der anderen Seite, den Titel des Gegenstands, den Betrag eines Angebots und einen Link, nie den Text der Nachrichten.</li>
          <li>Wir speichern den Betrag der Angebote und ihren Ausgang (angenommen, abgelehnt, Gegenangebot) sowie einen Fingerabdruck der IP-Adresse, um Missbrauch zu begrenzen.</li>
          <li>Bei Auktionen sehen die Teilnehmenden den Vornamen und das Profilbild jeder bietenden Person sowie den Betrag jedes Gebots. Die verkaufende Person wird per E-Mail über neue Gebote informiert, eine bietende Person, wenn sie überboten wird; am Ende werden Gewinner und Verkäufer in der Nachrichtenfunktion in Kontakt gebracht, und beide erhalten eine E-Mail mit dem Pseudonym der anderen Seite.</li>
        </ul>
        <p>Zweck: Käufer und Verkäufer in Kontakt bringen. Rechtsgrundlage: die Erfüllung des von Ihnen gewünschten Dienstes (Art. 6 Abs. 1 lit. b DSGVO) und, zur Missbrauchsabwehr, unser berechtigtes Interesse (Art. 6 Abs. 1 lit. f DSGVO).</p>
        <p>Speicherdauer: Eine Unterhaltung, ihre Angebote und die Adresse eines Gasts werden 12 Monate nach der letzten Nachricht gelöscht; eine nie bestätigte Nachricht nach 30 Tagen. Jede Person kann eine Unterhaltung jederzeit aus ihren Nachrichten löschen.</p>
        <p>Außer bei Online-Zahlung (Abschnitt 10 bis) ist TiROiR weder an der Bezahlung noch an der Übergabe des Gegenstands beteiligt; beides geschieht direkt zwischen Käufer und Verkäufer.</p>
      </LegalSection>

      <LegalSection title="10 bis. Online bezahlte Verkäufe">
        <p>Hat eine verkaufende Person Online-Zahlungen aktiviert, kann die kaufende Person auf TiROiR bezahlen (siehe die <a href="/conditions-ventes">Verkaufsbedingungen</a>). Die Zahlung wird von <strong>Stripe</strong> abgewickelt, das für Kartendaten, Betrugsbekämpfung und die Identitätsprüfung der Verkäufer als eigenständiger Verantwortlicher handelt, nach seiner eigenen Datenschutzerklärung. TiROiR sieht niemals Kartennummern oder IBAN.</p>
        <ul>
          <li><strong>Käufer</strong>: Wir speichern die Bestellung (Gegenstand, Beträge, Daten, Schritte) und, bei Postversand, den bei Stripe eingegebenen Namen und die Lieferadresse. Diese Adresse wird nur der verkaufenden Person dieser Bestellung angezeigt und 90 Tage nach Abschluss des Verkaufs (Auszahlung oder Erstattung) gelöscht.</li>
          <li><strong>Verkäufer</strong>: Stripe erhebt Identität, Geburtsdatum, Adresse und Bankverbindung; TiROiR speichert nur die Kennung des Stripe-Kontos und dessen Status (aktiv oder nicht).</li>
          <li><strong>Gemeldetes Problem</strong>: Grund und Nachricht der kaufenden Person werden von TiROiR zur Entscheidung gelesen und anschließend mit der Bestellung gespeichert.</li>
          <li><strong>Steuermeldung (DAC7)</strong>: Für Verkäufer mit mehr als 30 Verkäufen oder 2.000 € im Jahr erhält TiROiR von Stripe oder erfragt Name, Geburtsdatum, Adresse, Steuernummer und IBAN und übermittelt sie an die französische Steuerverwaltung, die sie mit den anderen Staaten der Europäischen Union austauschen kann.</li>
        </ul>
        <p>Zwecke und Rechtsgrundlagen: Durchführung des Verkaufs und der Zahlung (Art. 6 Abs. 1 lit. b DSGVO); gesetzliche Buchführungs- und Steuerpflichten (Art. 6 Abs. 1 lit. c DSGVO); Betrugsbekämpfung (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO).</p>
        <p>Speicherdauer: Bestellungen und Rechnungen 10 Jahre (Buchführungspflicht); DAC7-Daten 10 Jahre nach dem gemeldeten Jahr (Artikel L102 AG des französischen livre des procédures fiscales); die Lieferadresse 90 Tage nach Abschluss des Verkaufs.</p>
      </LegalSection>

      <LegalSection title="10 ter. Verkäufe zwischen Unternehmen">
        <p>Ein Verkäufer, der seine Rechnungsangaben ausfüllt, verkauft gewerblich, auf Rechnung (siehe die <a href="/conditions-ventes">Verkaufsbedingungen</a>). Nur Unternehmen können ihm dann ein Angebot machen, bieten oder bezahlen; ein Angebot ohne Konto ist nicht möglich.</p>
        <ul>
        <li><strong>Rechnungsangaben des Verkäufers</strong>: Firmenname, Adresse, Land, SIRET, USt-IdNr. falls vorhanden, Umsatzsteuerregelung und Rechnungspräfix.</li>
        <li><strong>Unternehmensangaben des Käufers</strong>: Firmenname, Land, SIRET oder Registernummer, USt-IdNr. falls vorhanden. Wir prüfen das Format der Nummern; wir fragen kein Register ab.</li>
        <li>Diese Angaben stehen auf Rechnungen und Gutschriften: die des Verkäufers sieht der Käufer, die des Käufers der Verkäufer, nur für Verkäufe zwischen ihnen.</li>
        <li><strong>Auszahlungskonto</strong>: Es bleibt bei Stripe. Um es dem Verkäufer unter „Meine Verkäufe“ anzuzeigen, lesen wir bei Stripe den Namen der Bank und die letzten 4 Ziffern der IBAN, ohne sie zu speichern.</li>
        </ul>
        <p>Zwecke und Rechtsgrundlagen: gewerbliche Verkäufe Unternehmen vorbehalten und Rechnungen ausstellen (Vertragserfüllung, Art. 6 Abs. 1 lit. b DSGVO; buchhalterische und steuerliche Pflichten, Art. 6 Abs. 1 lit. c).</p>
        <p>Speicherdauer: die Angaben, solange das Konto besteht (Sie können sie jederzeit ändern, sie werden mit dem Konto gelöscht); die Rechnungen und Gutschriften, die sie enthalten, 10 Jahre (Aufbewahrungspflicht).</p>
      </LegalSection>

      <LegalSection title="11. Minderjährige">
        <p>TiROiR richtet sich nicht an Personen unter 13 Jahren. Wir erheben wissentlich keine personenbezogenen Daten von Kindern.</p>
      </LegalSection>

      <LegalSection title="12. Änderungen">
        <p>Jede wesentliche Änderung dieser Erklärung wird Ihnen mindestens 30 Tage vor ihrem Inkrafttreten per E-Mail und in der App mitgeteilt.</p>
      </LegalSection>

      <LegalSection title="Kontakt">
        <p>Bei Fragen zu dieser Erklärung oder zu Ihren personenbezogenen Daten:</p>
        <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      </LegalSection>
    </>
  )
}
