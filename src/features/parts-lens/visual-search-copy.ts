/** Keep the compact visual-search disclosure available in all supported locales. */
const en = {
  title: "Search by image",
  intro:
    "Find visually similar offers on eBay, independently of your AI connection.",
  image: "Image",
  consent:
    "I have permission to send this selected image to eBay and removed private details.",
  search: "Search eBay by image",
  pending: "Finding visual matches…",
  empty: "No visual matches found. Try a closer crop or keyword search.",
  unavailable:
    "Visual search is unavailable. Try Google Lens or keyword search.",
  quota: "Retailer allowance reached. Try again later.",
  matches: "Visual matches · eBay Germany",
  warning:
    "Visual similarity does not confirm exact identity, compatibility or availability. Check the part number and retailer.",
  shipping: "Shipping unknown",
  link: "Open listing",
  download: "Download image",
  google: "Open Google Lens",
  handoff:
    "For wider web matches, download the selected image and upload it using Google's image-search button. The image is not sent automatically.",
} as const;
type Copy = Record<keyof typeof en, string>;
const translations: Record<string, Copy> = {
  en,
  de: {
    title: "Bildersuche",
    intro:
      "Finde optisch ähnliche eBay-Angebote, unabhängig von deiner KI-Verbindung.",
    image: "Bild",
    consent:
      "Ich darf dieses ausgewählte Bild an eBay senden und habe private Details entfernt.",
    search: "Auf eBay nach Bild suchen",
    pending: "Bildtreffer werden gesucht…",
    empty:
      "Keine Bildtreffer. Versuche einen kleineren Ausschnitt oder die Stichwortsuche.",
    unavailable:
      "Bildersuche nicht verfügbar. Nutze Google Lens oder die Stichwortsuche.",
    quota: "Händlerlimit erreicht. Versuche es später.",
    matches: "Bildtreffer · eBay Deutschland",
    warning:
      "Optische Ähnlichkeit bestätigt weder das genaue Teil noch Passform oder Verfügbarkeit. Prüfe Teilenummer und Händler.",
    shipping: "Versand unbekannt",
    link: "Angebot öffnen",
    download: "Bild herunterladen",
    google: "Google Lens öffnen",
    handoff:
      "Für weitere Webtreffer lade das ausgewählte Bild herunter und lade es über Googles Bildersuche hoch. Es wird nicht automatisch übertragen.",
  },
  el: {
    title: "Αναζήτηση με εικόνα",
    intro:
      "Βρες οπτικά παρόμοιες προσφορές στο eBay, ανεξάρτητα από τη σύνδεση AI.",
    image: "Εικόνα",
    consent:
      "Έχω άδεια να στείλω την επιλεγμένη εικόνα στο eBay και αφαίρεσα προσωπικά στοιχεία.",
    search: "Αναζήτηση εικόνας στο eBay",
    pending: "Αναζήτηση οπτικών αποτελεσμάτων…",
    empty:
      "Δεν βρέθηκαν οπτικά αποτελέσματα. Δοκίμασε μικρότερη περιοχή ή λέξεις-κλειδιά.",
    unavailable:
      "Η αναζήτηση εικόνας δεν είναι διαθέσιμη. Δοκίμασε Google Lens ή λέξεις-κλειδιά.",
    quota: "Εξαντλήθηκε το όριο αναζήτησης. Δοκίμασε αργότερα.",
    matches: "Οπτικά αποτελέσματα · eBay Γερμανίας",
    warning:
      "Η οπτική ομοιότητα δεν επιβεβαιώνει ακριβές εξάρτημα, συμβατότητα ή διαθεσιμότητα. Έλεγξε αριθμό εξαρτήματος και πωλητή.",
    shipping: "Άγνωστα έξοδα αποστολής",
    link: "Άνοιγμα προσφοράς",
    download: "Λήψη εικόνας",
    google: "Άνοιγμα Google Lens",
    handoff:
      "Για περισσότερα αποτελέσματα στο διαδίκτυο, κατέβασε την εικόνα και ανέβασέ την στην αναζήτηση εικόνων Google. Δεν αποστέλλεται αυτόματα.",
  },
  sq: {
    title: "Kërko me imazh",
    intro:
      "Gjej oferta të ngjashme vizualisht në eBay, pa përdorur lidhjen AI.",
    image: "Imazhi",
    consent:
      "Kam leje ta dërgoj imazhin e zgjedhur në eBay dhe kam hequr të dhënat private.",
    search: "Kërko në eBay me imazh",
    pending: "Duke kërkuar imazhe të ngjashme…",
    empty:
      "Nuk u gjetën rezultate vizuale. Provo një pamje më të afërt ose fjalë kyçe.",
    unavailable:
      "Kërkimi vizual nuk është i disponueshëm. Provo Google Lens ose fjalë kyçe.",
    quota: "Kufiri i kërkimeve u arrit. Provo më vonë.",
    matches: "Rezultate vizuale · eBay Gjermani",
    warning:
      "Ngjashmëria vizuale nuk konfirmon pjesën e saktë, përputhshmërinë ose disponueshmërinë. Kontrollo numrin e pjesës dhe shitësin.",
    shipping: "Transporti i panjohur",
    link: "Hap ofertën",
    download: "Shkarko imazhin",
    google: "Hap Google Lens",
    handoff:
      "Për më shumë rezultate, shkarko imazhin dhe ngarkoje te kërkimi me imazhe në Google. Nuk dërgohet automatikisht.",
  },
  ja: {
    title: "画像で検索",
    intro: "AI接続とは別に、eBayで見た目が似ている商品を検索します。",
    image: "画像",
    consent: "選択した画像をeBayに送信する権限があり、個人情報を除去しました。",
    search: "eBayで画像検索",
    pending: "類似画像を検索中…",
    empty:
      "画像検索結果がありません。対象を拡大撮影するか、キーワード検索をお試しください。",
    unavailable:
      "画像検索を利用できません。Google Lensまたはキーワード検索をお試しください。",
    quota: "検索上限に達しました。後ほどお試しください。",
    matches: "画像検索結果 · eBayドイツ",
    warning:
      "外観の類似性は、同一部品、適合性、在庫を保証しません。品番と販売店を確認してください。",
    shipping: "送料不明",
    link: "商品ページを開く",
    download: "画像をダウンロード",
    google: "Google Lensを開く",
    handoff:
      "ウェブ全体で検索する場合は画像をダウンロードし、Googleの画像検索からアップロードしてください。自動送信されません。",
  },
};
export function visualSearchCopy(locale: string) {
  return translations[locale] ?? en;
}
