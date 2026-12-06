// Store imagery from the installed release candidate in Chromium.
// All imagery and listing text below are synthetic examples, not retailer results.
import { mkdir, mkdtemp, readFile, writeFile, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const extension = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
const playwrightEntry = process.env.CAPCAR_PLAYWRIGHT_ENTRY;
if (!playwrightEntry) throw Error("Set CAPCAR_PLAYWRIGHT_ENTRY to the pinned Playwright module.");
const { chromium } = await import(pathToFileURL(playwrightEntry).href);
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "capcar-store-fixture-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  viewport: { width: 420, height: 800 },
  deviceScaleFactor: 1,
  args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension],
});
try {
  // No network requests to production or providers are needed by any screenshot.
  await context.route("https://**/*", (route) => route.abort());
  const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 20000 });
  const extensionId = new URL(worker.url()).hostname;
  const root = "chrome-extension://" + extensionId + "/";
  const pages = context.pages();
  const panel = pages[0] || await context.newPage();
  const browserErrors = [];
  panel.on("pageerror", (error) => browserErrors.push(error.message));
  const art = await context.newPage();
  const files = {};
  const png = async (name, page, w, h) => {
    const bytes = await page.screenshot({ path: join(output, name), animations: "disabled", fullPage: false });
    assert.equal(bytes.readUInt32BE(16), w, name + " width");
    assert.equal(bytes.readUInt32BE(20), h, name + " height");
    files[name] = { width: w, height: h, sha256: createHash("sha256").update(bytes).digest("hex") };
    return bytes;
  };
  const icon = await readFile(join(extension, "icons/icon-128.png"));
  await copyFile(join(extension, "icons/icon-128.png"), join(output, "chrome-icon-128.png"));
  files["chrome-icon-128.png"] = { width: icon.readUInt32BE(16), height: icon.readUInt32BE(20) };
  const logo = "data:image/png;base64," + icon.toString("base64");
  const base = "*{box-sizing:border-box}html,body{margin:0;height:100%;background:#100d0a;color:#fff5e7;font-family:system-ui,sans-serif}body{overflow:hidden}h1,h2,p{margin:0}.eyebrow{font-size:13px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#efbd88}.wheel{filter:drop-shadow(0 20px 30px #0008)}";
  // Original diagram: a generic automotive alloy wheel, not a real brand/product.
  const wheel = '<svg class="wheel" width="480" height="480" viewBox="0 0 480 480" aria-label="Illustrative generic alloy wheel"><defs><radialGradient id="tire"><stop offset="0" stop-color="#56534e"/><stop offset=".75" stop-color="#1c1b1a"/><stop offset="1" stop-color="#090909"/></radialGradient><linearGradient id="rim" x2="1" y2="1"><stop stop-color="#c4bbb0"/><stop offset=".5" stop-color="#686661"/><stop offset="1" stop-color="#d6ccbc"/></linearGradient></defs><circle cx="240" cy="240" r="216" fill="url(#tire)" stroke="#37322c" stroke-width="6"/><circle cx="240" cy="240" r="167" fill="#242220" stroke="url(#rim)" stroke-width="12"/><circle cx="240" cy="240" r="144" fill="#121110" stroke="#3a3732" stroke-width="2"/>' +
    Array.from({length:10},(_,i)=>'<g transform="rotate('+i*36+' 240 240)"><path d="M229 212 L215 102 Q240 92 265 102 L251 212 L240 225 Z" fill="url(#rim)" stroke="#4f4b45" stroke-width="1.5"/></g>').join("")+
    '<circle cx="240" cy="240" r="52" fill="url(#rim)" stroke="#444" stroke-width="3"/><circle cx="240" cy="240" r="24" fill="#2c2926"/><g fill="#211e1b">'+Array.from({length:5},(_,i)=>'<circle cx="240" cy="203" r="6" transform="rotate('+i*72+' 240 240)"/>').join("")+'</g><path d="M84 116Q240 -20 396 116" fill="none" stroke="#d2c0ae" opacity=".12" stroke-width="3"/></svg>';

  async function compose(name, headline, description, panelShot, label) {
    await art.setViewportSize({ width: 1280, height: 800 });
    await art.setContent('<!doctype html><style>'+base+
      'body{display:grid;grid-template-columns:860px 420px}aside{border-left:1px solid #675041;height:800px}aside img{width:420px;height:800px;display:block}.scene{padding:56px 58px 40px;display:flex;flex-direction:column;position:relative;background:radial-gradient(ellipse at 45% 70%,#34261b,#16110d 65%)}.brand{display:flex;align-items:center;gap:12px;font-size:17px;font-weight:700}.brand img{width:38px;height:38px}.hero{margin-top:44px;max-width:710px}.hero h1{font-size:55px;line-height:1.03;letter-spacing:-.045em;margin-top:13px}.hero p{font-size:19px;line-height:1.45;color:#d2c0ae;margin-top:14px;max-width:650px}.art{margin:12px auto 0;display:flex;align-items:center;gap:30px}.art .wheel{width:320px;height:320px}.detail{border-left:1px solid #675041;padding-left:19px;font-size:14px;color:#d2c0ae;line-height:1.65}.foot{margin-top:auto;font-size:12px;color:#b8a697;letter-spacing:.05em}</style>'+
      '<section class="scene"><div class="brand"><img src="'+logo+'" alt=""><span>CapCar / Offer Clipper</span></div><div class="hero"><div class="eyebrow">'+label+'</div><h1>'+headline+'</h1><p>'+description+'</p></div><div class="art">'+wheel+'<div class="detail"><strong>Example part</strong><br>Generic alloy wheel<br>Illustrative demo only</div></div><div class="foot">CAPCAR.DEV &nbsp; · &nbsp; Actual extension interface · fictional demo context</div></section><aside><img alt="Captured actual Offer Clipper interface" src="data:image/png;base64,'+panelShot.toString("base64")+'"></aside>');
    await art.locator("aside img").evaluate((img)=>img.decode());
    await png(name, art,1280,800);
  }

  // 1. Actual first launch, with no account or permissions.
  await panel.setViewportSize({ width: 420, height: 800 });
  await panel.goto(root+"panel.html");
  await panel.locator("#quick-tour").waitFor({ state: "visible" });
  await panel.locator("#tour-title").waitFor({ state:"visible" });
  const welcome = await panel.screenshot({ fullPage:false, animations:"disabled" });
  await compose("01-quick-start-1280x800.png","Get started in three steps.","A short optional guide explains Shopping, Lens and personal settings.",welcome,"01 / Quick start");

  // 2. Complete the real guide, then use the real manual search field without a retailer account.
  for (let i=0;i<3;i++) await panel.locator("#tour-next").click();
  await panel.locator("#quick-tour").waitFor({ state:"hidden" });
  if (await panel.locator("#show-manual-search").isVisible()) await panel.locator("#show-manual-search").click();
  await panel.locator("#title").fill("BMW E90 alloy wheels");
  await panel.locator("#compare").waitFor({state:"visible"});
  assert.equal(await panel.locator("#compare").isEnabled(),true);
  const shop = await panel.screenshot({ fullPage:false, animations:"disabled" });
  await compose("02-shopping-1280x800.png","Find the next upgrade.","Search by part name or review a supported listing. Compare at your pace.",shop,"02 / Shopping");

  // 3. Real local upload/crop flow using the original synthetic wheel graphic.
  await art.setViewportSize({width:640,height:500});
  await art.setContent("<!doctype html><style>"+base+"body{display:grid;place-items:center;background:#35302b}</style>"+wheel);
  const demo = await art.screenshot({type:"jpeg",quality:90});
  const lens = await context.newPage();
  lens.on("pageerror", (error)=>browserErrors.push(error.message));
  await lens.setViewportSize({width:420,height:800});
  await lens.goto(root+"panel.html#lens");
  await lens.locator("#lens-view").waitFor({state:"visible"});
  await lens.locator("#lens-import summary").click();
  await lens.locator("#lens-file").setInputFiles({name:"demo-alloy-wheel.jpg",mimeType:"image/jpeg",buffer:demo});
  await lens.locator("#lens-crop").waitFor({state:"visible"});
  await lens.locator("#lens-crop-preview").evaluate(img=>img.decode());
  await lens.locator("#lens-import summary").click();
  const crop = await lens.screenshot({fullPage:false,animations:"disabled"});
  await compose("03-parts-lens-1280x800.png","Spot it. Search it.","Choose a local photo or frame. Adjust the crop before selecting a search provider.",crop,"03 / Parts Lens");

  // 4. Settings screenshot from the actual extension at a desktop viewport.
  const settings = await context.newPage();
  settings.on("pageerror",(error)=>browserErrors.push(error.message));
  await settings.setViewportSize({width:1280,height:800});
  await settings.goto(root+"options.html");
  await settings.locator("#show-garage").waitFor({state:"visible"});
  assert.equal(await settings.locator("#show-garage").isChecked(),false);
  await png("04-settings-1280x800.png",settings,1280,800);
  assert.deepEqual(browserErrors,[], "Extension-page JavaScript errors");

  // Store icon: use the actual package icon. Render the Edge logo without altering its mark.
  await art.setViewportSize({width:300,height:300});
  await art.setContent('<!doctype html><style>'+base+'body{display:grid;place-items:center;background:#17110d}img{width:236px;height:236px;object-fit:contain}</style><img src="'+logo+'" alt="CapCar logo">');
  await art.locator("img").evaluate(img=>img.decode());
  await png("edge-logo-300x300.png",art,300,300);

  // Promotional tiles contain the approved CapCar mark and simple product copy;
  // these are marketing art rather than screenshots.
  for(const [name,w,h] of [["promo-small-440x280.png",440,280],["promo-marquee-1400x560.png",1400,560]]) {
    const small=w===440;
    await art.setViewportSize({width:w,height:h});
    await art.setContent('<!doctype html><style>'+base+
       'body{display:flex;align-items:center;background:radial-gradient(ellipse at 85% 60%,#4c3423,#100d0a 74%);padding:'+(small?'22px':'78px')+';gap:'+(small?'16px':'64px')+'}.copy{flex:1;min-width:0}.mark{width:'+(small?'64px':'154px')+';height:auto}.eyebrow{font-size:'+(small?'10px':'18px')+'}h1{font-size:'+(small?'36px':'90px')+';line-height:1.04;letter-spacing:-.045em;margin:10px 0}.line{font-size:'+(small?'14px':'26px')+';color:#d2c0ae;line-height:1.35}.wheel{width:'+(small?'144px':'445px')+';height:auto;flex:none}</style>'+
       '<div class="copy"><img class="mark" src="'+logo+'" alt=""><div class="eyebrow">CAPCAR / MARKETPLACE</div><h1>Offer Clipper</h1><p class="line">Spot a part. Find an offer.</p></div>'+wheel);
    await art.locator("img").evaluate(img=>img.decode());
    await png(name,art,w,h);
  }
  await writeFile(join(output,"asset-manifest.json"),JSON.stringify({sourceVersion:"2.0.3",screenshots:"Actual installed Chromium extension with clearly labeled fictional demo illustrations; no live retailer or AI requests.",files},null,2)+"\n");
  console.log("PASS: installed extension screenshots, local image import, three-step guide, settings and all image dimensions.");
} finally {
  await context.close();
}
