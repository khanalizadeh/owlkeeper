# Owlkeeper

A Firefox extension for collecting Duolingo sentence pairs, extracting flashcards, and exporting them to Anki. Supports English paired with French, Spanish, or German.

## Permanent Firefox installation

Firefox requires a Mozilla-signed XPI for permanent installation. To sign this extension for personal use, zip the contents of `extension/` with `manifest.json` at the archive root. Sign in to [Mozilla’s Add-ons Developer Hub](https://addons.mozilla.org/developers/) and submit it using **On your own** for unlisted distribution. After Mozilla signs it, download the XPI and open **Add-ons and themes → gear menu → Install Add-on From File** in Firefox. Keep the existing add-on ID when signing updates. [Submit an add-on](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) · [Install a signed XPI](https://extensionworkshop.com/documentation/publish/install-self-distributed/)

Owlkeeper’s [privacy notice](extension/PRIVACY.md) describes local storage, optional online translation, and local Anki export.

## Try it

1. In Firefox 140 or newer, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select [extension/manifest.json](extension/manifest.json). Reload any Duolingo tabs already open. Firefox removes temporary installations when it restarts. [Mozilla's installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
2. Select your **Study language for new captures** in Owlkeeper, then do a translation lesson with the Duolingo interface in English. Owlkeeper reads displayed corrections and accepted answers. If only the prompt is readable, it queues it with the other side blank. You can also highlight text and choose **Queue selection in Owlkeeper** in the right-click menu.
3. Open **Owlkeeper** from Firefox's Extensions menu when you're done. In the **Inbox**, edit either side, swap languages if needed, or add notes such as `apprendre à + infinitif`. Choose **Keep pair** or **Discard**. The **Kept** view holds the pairs you selected.
4. For a missing translation, select **Find translation** to look up the filled side offline. FreeDict supplies 8,505 French headwords. To use your own dictionary for French, Spanish, or German, select the language and import a UTF-8 TSV under **Offline dictionary**. Use English in the first column and the study language in the second, with no header.
5. To study part of a pair, choose **Extract card** from **Inbox** or **Kept**. Highlight words in the two source boxes to fill the cue and answer. Edit either field and choose **Save card**. The editor stays open so you can extract another card. Open **Cards** to find each saved card and its full source pair.

## Export saved cards to Anki

1. Install or open [Anki Desktop](https://apps.ankiweb.net/) on the same computer as Firefox.
2. In Anki Desktop, go to **Tools → Add-ons → Get Add-ons**. Enter `2055492159` to install AnkiConnect, then restart Anki. Owlkeeper uses the default local address and port, `127.0.0.1:8765`. If you've already configured an API key in AnkiConnect, enter it in Owlkeeper under **Cards → AnkiConnect settings** before loading decks. The key stays in the current Owlkeeper tab. [AnkiConnect](https://ankiweb.net/shared/info/2055492159) · [API documentation](https://github.com/ankiultimate/anki-connect/blob/master/README.md#application-interface-for-developers)
3. Use **Create Deck** in Anki or choose a deck you already have. Keep Anki open.
4. In Owlkeeper, open **Cards**, click **Load decks**, and allow Firefox’s permission prompt. If Anki asks whether to allow Owlkeeper’s `moz-extension://…` origin, approve it there too. Choose the deck and leave the direction on **English → study language**. Choose **Study language → English** to reverse the front and back.
5. Select the cards you want, or click **Select all**, then **Export selected**. Owlkeeper creates its own note type automatically. In Anki, open **Browse** and search `tag:owlkeeper` to find the exported notes. The original source sentences appear below the answer.

Owlkeeper keeps its saved copies. Repeating an export to the same deck in the same direction skips cards already there. If you export a French, Spanish, or German card, its original study language determines the answer and context labels, even if you have switched the capture language since saving it.

## Listening exercises

- For supported **Type what you hear** and word-bank listening exercises, Owlkeeper queues the accepted transcription or displayed correction after grading.
- With automatic capture enabled, Owlkeeper opens **View transcript** when Duolingo offers it after a listening lesson. Close the transcript and open Owlkeeper to review recognized turns in their original order. Select **Refresh** if the inbox is already open.
- If the transcript layout is unrecognized, highlight it and choose **Import selected transcript into Owlkeeper**, or paste it into **Import listening transcript**. Check that each speaker turn is on its own line, then select **Queue dialogue turns**. For turns without English, highlight a chunk and select **Find English cue** for dictionary lookup or **Translate online**. Choose your study language before a Radio lesson if the transcript has no language markers.

## Online translation

Select **Translate online** when the English field or cue is blank. After you allow the optional Firefox permission, Owlkeeper sends the source text to MyMemory and fills the English field for you to review. Each click sends one passage. MyMemory accepts anonymous requests up to 500 UTF-8 bytes per passage and 5,000 characters per day. You can revoke the permission in Firefox’s Add-ons Manager. [MyMemory API](https://mymemory.translated.net/doc/spec.php) · [Usage limits](https://mymemory.translated.net/doc/usagelimits.php)

## Scope

- The collector targets visible translation and transcription exercises on Duolingo lesson and practice pages. Its coverage depends on the rendered markup. Other exercise types and unusual layouts may require manual capture. When the source language is unclear, the inbox uses the selected study language and asks you to verify the order.
- Dictionary lookup matches whole entries, including phrases if the dictionary contains them. It does not generate sentence translations or infer conjugations.
- The review inbox, kept pairs, extracted cards, and dictionary are stored in Firefox. Capture and dictionary lookup run locally. Online translation sends the requested passage to MyMemory. Anki export sends selected cards to AnkiConnect on this computer.

## Development

The `extension/` directory is the unpacked add-on. There is no build step. After editing, reload it from `about:debugging` and refresh Duolingo. Try a correct typed answer, an incorrect answer with a displayed correction, and a word-bank answer. Check the stored text and language order in the inbox, then keep one result and discard another. Some DOM selectors are based on the layouts documented in [Duolingo Solution Viewer's UI code](https://github.com/blmage/duolingo-solution-viewer/blob/master/src/common/ui.js).

## Dictionary attribution

The bundled French–English FreeDict Dictionary is version 0.4.1. Copyright 1999 Horst Eyermann, 2010 John Darrington, and 2017 the FreeDict project. It is distributed under GPL-2.0-or-later. The bundled gzip contains the unmodified upstream TEI XML, including the original copyright and contributor notices. [FreeDict downloads](https://freedict.org/downloads/) · [Pinned dictionary source](https://github.com/freedict/fd-dictionaries/blob/5bdceeac8d0dba3298c1bebe734f60d54dad30f7/fra-eng/fra-eng.tei) · [License](extension/dictionary/COPYING)
