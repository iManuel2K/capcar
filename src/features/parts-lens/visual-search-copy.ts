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

  google: "Search with Google Lens",
  handoff:
    "Uses Offer Clipper to send only the selected image to Google. Use permitted images without private details. First use may need Google-site permission.",
  bridgeMissing:
    "Automatic upload needs Offer Clipper 1.7 or newer in Chrome or Edge. Install or update it, then reload this page.",
  install: "Get Offer Clipper",
  googlePending: "Opening Google Lens with your image…",
  googleOpened:
    "Image handed to Offer Clipper. Follow the new tab for Google Lens results.",
  googleFailed:
    "Could not open the automatic handoff. Reload the page and extension, or use the manual options.",
  manual: "Manual image upload options",
  manualGoogle: "Open Google Images manually",
  copy: "Copy selected image",
  copied:
    "Image copied. Paste into Google Images if supported, or use the file upload.",
  copyFailed: "Could not copy the image. Download it instead.",
  paste: "Paste screenshot",
  pasteHelp: "Click here, then Ctrl+V or Cmd+V",
  pasteEmpty: "No image found in the pasted content.",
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

    google: "Mit Google Lens suchen",
    handoff:
      "Offer Clipper sendet nur das ausgewählte Bild an Google. Nutze erlaubte Bilder ohne private Details. Bei der ersten Nutzung ist ggf. eine Google-Berechtigung nötig.",
    bridgeMissing:
      "Der automatische Upload benötigt Offer Clipper 1.7 oder neuer in Chrome oder Edge. Installiere oder aktualisiere die Erweiterung und lade diese Seite neu.",
    install: "Offer Clipper herunterladen",
    googlePending: "Google Lens wird mit deinem Bild geöffnet…",
    googleOpened:
      "Bild an Offer Clipper übergeben. Folge dem neuen Tab für die Ergebnisse.",
    googleFailed:
      "Automatische Übergabe fehlgeschlagen. Lade Seite und Erweiterung neu oder nutze die manuellen Optionen.",
    manual: "Manuelle Upload-Optionen",
    manualGoogle: "Google Bilder manuell öffnen",
    copy: "Ausgewähltes Bild kopieren",
    copied:
      "Bild kopiert. Füge es bei Google Bilder ein, falls unterstützt, oder lade die Datei hoch.",
    copyFailed:
      "Bild konnte nicht kopiert werden. Lade es stattdessen herunter.",
    paste: "Screenshot einfügen",
    pasteHelp: "Hier klicken, dann Strg+V oder Cmd+V",
    pasteEmpty: "Es wurde kein Bild eingefügt.",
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

    google: "Αναζήτηση με Google Lens",
    handoff:
      "Το Offer Clipper στέλνει μόνο την επιλεγμένη εικόνα στην Google. Χρησιμοποίησε εικόνες με άδεια και χωρίς προσωπικά στοιχεία. Την πρώτη φορά μπορεί να ζητηθεί άδεια πρόσβασης.",
    bridgeMissing:
      "Η αυτόματη μεταφόρτωση χρειάζεται Offer Clipper 1.7 ή νεότερο σε Chrome ή Edge. Εγκατέστησε ή ενημέρωσε την επέκταση και ανανέωσε τη σελίδα.",
    install: "Λήψη Offer Clipper",
    googlePending: "Άνοιγμα Google Lens με την εικόνα σου…",
    googleOpened:
      "Η εικόνα παραδόθηκε στο Offer Clipper. Δες τα αποτελέσματα στη νέα καρτέλα.",
    googleFailed:
      "Η αυτόματη μεταφορά απέτυχε. Ανανέωσε τη σελίδα και την επέκταση ή χρησιμοποίησε τις μη αυτόματες επιλογές.",
    manual: "Μη αυτόματη μεταφόρτωση",
    manualGoogle: "Άνοιγμα Google Images",
    copy: "Αντιγραφή επιλεγμένης εικόνας",
    copied:
      "Η εικόνα αντιγράφηκε. Επικόλλησέ την στο Google Images, αν υποστηρίζεται, ή ανέβασε το αρχείο.",
    copyFailed: "Δεν έγινε αντιγραφή. Κατέβασε την εικόνα.",
    paste: "Επικόλληση στιγμιότυπου",
    pasteHelp: "Κάνε κλικ εδώ και πάτησε Ctrl+V ή Cmd+V",
    pasteEmpty: "Δεν βρέθηκε εικόνα.",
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

    google: "Kërko me Google Lens",
    handoff:
      "Offer Clipper dërgon vetëm imazhin e zgjedhur te Google. Përdor imazhe me leje dhe pa të dhëna private. Herën e parë mund të kërkohet leje.",
    bridgeMissing:
      "Ngarkimi automatik kërkon Offer Clipper 1.7 ose më të ri në Chrome ose Edge. Instaloje ose përditësoje dhe rifresko faqen.",
    install: "Shkarko Offer Clipper",
    googlePending: "Po hapet Google Lens me imazhin tënd…",
    googleOpened:
      "Imazhi iu dorëzua Offer Clipper. Shiko rezultatet në skedën e re.",
    googleFailed:
      "Dërgimi automatik dështoi. Rifresko faqen dhe shtesën ose përdor opsionet manuale.",
    manual: "Opsionet e ngarkimit manual",
    manualGoogle: "Hap Google Images manualisht",
    copy: "Kopjo imazhin e zgjedhur",
    copied:
      "Imazhi u kopjua. Ngjite te Google Images nëse mbështetet, ose ngarko skedarin.",
    copyFailed: "Imazhi nuk u kopjua. Shkarkoje atë.",
    paste: "Ngjit pamjen e ekranit",
    pasteHelp: "Kliko këtu, pastaj Ctrl+V ose Cmd+V",
    pasteEmpty: "Nuk u gjet asnjë imazh.",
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

    google: "Google Lens で検索",
    handoff:
      "Offer Clipper は選択した画像だけを Google に送信します。許可された画像を使い、個人情報を取り除いてください。初回はサイトへのアクセス許可が必要になる場合があります。",
    bridgeMissing:
      "自動アップロードには Chrome または Edge の Offer Clipper 1.7 以降が必要です。インストールまたは更新してからページを再読み込みしてください。",
    install: "Offer Clipper を入手",
    googlePending: "画像を使って Google Lens を開いています…",
    googleOpened:
      "画像を Offer Clipper に渡しました。新しいタブで結果を確認してください。",
    googleFailed:
      "自動転送できませんでした。ページと拡張機能を再読み込みするか、手動で操作してください。",
    manual: "手動アップロード",
    manualGoogle: "Google 画像検索を手動で開く",
    copy: "選択した画像をコピー",
    copied:
      "画像をコピーしました。対応している場合は Google 画像検索に貼り付けるか、ファイルをアップロードしてください。",
    copyFailed: "画像をコピーできませんでした。ダウンロードしてください。",
    paste: "スクリーンショットを貼り付け",
    pasteHelp: "ここをクリックして Ctrl+V または Cmd+V",
    pasteEmpty: "貼り付けた内容に画像がありません。",
  },
};
export function visualSearchCopy(locale: string) {
  return translations[locale] ?? en;
}
