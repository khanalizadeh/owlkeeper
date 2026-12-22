const captureMenu = "capture-duolingo-selection";
const transcriptMenu = "import-duolingo-transcript";

browser.runtime.onInstalled.addListener(() => {
  browser.menus.create({
    id: captureMenu,
    title: "Queue selection in Owlkeeper",
    contexts: ["selection"],
    documentUrlPatterns: ["https://*.duolingo.com/*"],
  });
  browser.menus.create({
    id: transcriptMenu,
    title: "Import selected transcript into Owlkeeper",
    contexts: ["selection"],
    documentUrlPatterns: ["https://*.duolingo.com/*"],
  });
});

browser.menus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== captureMenu && info.menuItemId !== transcriptMenu) return;
  let prompt = info.selectionText?.trim();
  if (info.menuItemId === transcriptMenu && tab?.id !== undefined) {
    try {
      // Read the rendered selection because Firefox's menu text may flatten line breaks.
      prompt = await browser.tabs.sendMessage(tab.id, "owlkeeper-transcript-selection", { frameId: info.frameId ?? 0 }) || prompt;
    } catch {
      // The page can be unloaded or have been opened before the extension was installed.
    }
  }
  if (!prompt) return;
  const { captureLanguage } = await browser.storage.local.get("captureLanguage");
  const language = studyLanguage(captureLanguage);

  if (info.menuItemId === transcriptMenu) {
    const id = crypto.randomUUID();
    await browser.storage.session.set({ [id]: { text: prompt, language } });
    await browser.tabs.create({ url: browser.runtime.getURL(`editor.html?transcript=${id}`) });
    return;
  }

  const key = `pair:${crypto.randomUUID()}`;
  await browser.storage.local.set({
    [key]: { original: prompt, language, source: "Selection", createdAt: Date.now() },
  });
});

browser.action.onClicked.addListener(() =>
  browser.tabs.create({ url: browser.runtime.getURL("editor.html") })
);
