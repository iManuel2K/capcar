import type { AppLocale } from "@/i18n/config";

type OfferClipperCopy = {
  title: string;
  heading: string;
  description: string;
  account: string;
  install: string;
  privacy: string;
};

export const offerClipperCopy = {
  en: {
    title: "Car parts browser extension for Chrome & Edge",
    heading: "Save car part listings with Offer Clipper",
    description:
      "Collect public car part listings, including eBay offers, review prices and shipping, and keep your shortlist with CapCar. Free desktop beta.",
    account:
      "Try the extension without connecting an account. Pair it optionally to save offers to your private CapCar account. Listing prices and fitment are not verified; check the exact part before buying.",
    install: "Install the desktop beta",
    privacy: "Extension privacy policy",
  },
  de: {
    title: "Autoteile speichern: Browser-Erweiterung für Chrome & Edge",
    heading: "Autoteile-Angebote mit Offer Clipper speichern",
    description:
      "Sammle öffentliche Autoteile-Angebote, auch von eBay, prüfe Preis und Versand und führe deine Merkliste in CapCar. Kostenlose Desktop-Beta.",
    account:
      "Teste die Erweiterung ohne Kontoverbindung. Verbinde sie optional, um Angebote in deinem privaten CapCar-Konto zu speichern. Preise und Passgenauigkeit sind nicht verifiziert; prüfe das genaue Teil vor dem Kauf.",
    install: "Desktop-Beta installieren",
    privacy: "Datenschutz der Erweiterung",
  },
  el: {
    title: "Επέκταση ανταλλακτικών για Chrome και Edge",
    heading: "Αποθήκευσε αγγελίες ανταλλακτικών με το Offer Clipper",
    description:
      "Συγκέντρωσε δημόσιες αγγελίες ανταλλακτικών, και από το eBay, έλεγξε τιμές και μεταφορικά και κράτησε τις επιλογές σου στο CapCar. Δωρεάν beta για υπολογιστή.",
    account:
      "Δοκίμασε την επέκταση χωρίς σύνδεση λογαριασμού. Σύνδεσέ τη προαιρετικά για αποθήκευση στον ιδιωτικό λογαριασμό CapCar. Οι τιμές και η συμβατότητα δεν έχουν επαληθευτεί· έλεγξε το ακριβές ανταλλακτικό πριν την αγορά.",
    install: "Εγκατάσταση της beta για υπολογιστή",
    privacy: "Πολιτική απορρήτου της επέκτασης",
  },
  sq: {
    title: "Shtesë për pjesë makinash në Chrome dhe Edge",
    heading: "Ruaji ofertat për pjesë makinash me Offer Clipper",
    description:
      "Mblidh oferta publike për pjesë makinash, edhe nga eBay, kontrollo çmimet dhe transportin dhe mbaj listën tënde në CapCar. Beta falas për kompjuter.",
    account:
      "Provoje shtesën pa lidhur një llogari. Lidhe sipas dëshirës për të ruajtur ofertat në llogarinë tënde private CapCar. Çmimet dhe përshtatshmëria nuk janë verifikuar; kontrollo pjesën e saktë para blerjes.",
    install: "Instalo versionin beta për kompjuter",
    privacy: "Politika e privatësisë së shtesës",
  },
  ja: {
    title: "Chrome・Edge用 自動車パーツの保存拡張機能",
    heading: "Offer Clipperで自動車パーツの出品を保存",
    description:
      "eBayなどの公開パーツ出品を集め、価格や送料を確認してCapCarで候補を管理できます。デスクトップ向け無料ベータ版です。",
    account:
      "アカウントを連携せずに試すことができます。任意で連携すると、非公開のCapCarアカウントに出品情報を保存できます。価格や適合性は未検証です。購入前に正確な部品を確認してください。",
    install: "デスクトップ向けベータ版のインストール",
    privacy: "拡張機能のプライバシーポリシー",
  },
} satisfies Record<AppLocale, OfferClipperCopy>;
