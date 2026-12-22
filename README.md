# Owlkeeper

A Firefox extension for collecting English–French Duolingo sentence pairs and deciding which ones to study after the lesson.

## Try it

1. In Firefox 140 or newer, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select [extension/manifest.json](extension/manifest.json). Reload any Duolingo tabs already open. Firefox removes temporary installations when it restarts. [Mozilla's installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
2. Do a French translation lesson with the interface in English. Owlkeeper watches the rendered exercise after you submit your answer. It looks for a displayed correction or an accepted answer. If only the prompt is readable, it queues it with the other side blank. You can also highlight text and choose **Queue selection in Owlkeeper** in the right-click menu.
3. Open **Owlkeeper** from Firefox's Extensions menu when you're done. In the **Inbox**, edit either side, swap languages if needed, or add notes such as `apprendre à + infinitif`. Choose **Keep pair** or **Discard**. The **Kept** view holds the pairs you selected.
4. For a missing translation, select **Find translation** to look up the filled side in the local dictionary, then click the suggestion you want. FreeDict supplies 8,505 French headwords. You can replace it by importing a UTF-8 TSV under **Offline dictionary**. Use one English–French pair per line, separated by a tab, with no header. Separate rows can give multiple translations for an entry.
5. To study part of a pair, choose **Extract card** from **Inbox** or **Kept**. Highlight words in the English and French source boxes to fill the **English cue** and **French answer**. Edit either field and choose **Save card**. The editor stays open so you can highlight a different chunk and save another card. Open **Cards** to find each saved card and its full source pair.

## Listening exercises

- For supported **Type what you hear** and word-bank listening exercises, Owlkeeper queues the accepted French transcription or displayed correction after grading.
- With automatic capture enabled, Owlkeeper opens **View transcript** when Duolingo offers it after a listening lesson. Close the transcript and open Owlkeeper to review recognized turns in their original order. Select **Refresh** if the inbox is already open.
- If the transcript layout is unrecognized, highlight it and choose **Import selected transcript into Owlkeeper**, or paste it into **Import listening transcript**. Check that each speaker turn is on its own line, then select **Queue dialogue turns**. For French-only turns, highlight a French chunk and select **Find English cue** to look for an exact dictionary match, or enter your own cue.

## Online translation

Select **Translate online** when the English field or cue is blank. After you allow the optional Firefox permission, Owlkeeper sends the French field to MyMemory and fills the English field for you to review. Each click sends one French passage. MyMemory accepts anonymous requests up to 500 UTF-8 bytes per passage and 5,000 characters per day. You can revoke the permission in Firefox’s Add-ons Manager. [MyMemory API](https://mymemory.translated.net/doc/spec.php) · [Usage limits](https://mymemory.translated.net/doc/usagelimits.php)

## Scope

- The collector targets visible translation and transcription exercises on Duolingo lesson and practice pages. Its coverage depends on the rendered markup. Other exercise types and unusual layouts may require manual capture. When the source language is unclear, the inbox proposes French and asks you to verify the order.
- Dictionary lookup matches whole entries, including phrases if the dictionary contains them. It does not generate sentence translations or infer conjugations.
- The review inbox, kept pairs, extracted cards, and dictionary are stored in Firefox. Capture and dictionary lookup run locally. Only an explicit online translation request sends French text to MyMemory. Automatic capture can be paused from Owlkeeper. Anki transfer, note type, and deck configuration are deferred until the review workflow has been tried.

## Development

The `extension/` directory is the unpacked add-on. There is no build step. After editing, reload it from `about:debugging` and refresh Duolingo. Try a correct typed answer, an incorrect answer with a displayed correction, and a word-bank answer. Check the stored text and language order in the inbox, then keep one result and discard another. Some DOM selectors are based on the layouts documented in [Duolingo Solution Viewer's UI code](https://github.com/blmage/duolingo-solution-viewer/blob/master/src/common/ui.js).

## Dictionary attribution

The bundled French–English FreeDict Dictionary is version 0.4.1. Copyright 1999 Horst Eyermann, 2010 John Darrington, and 2017 the FreeDict project. It is distributed under GPL-2.0-or-later. The bundled gzip contains the unmodified upstream TEI XML, including the original copyright and contributor notices. [FreeDict downloads](https://freedict.org/downloads/) · [Pinned dictionary source](https://github.com/freedict/fd-dictionaries/blob/5bdceeac8d0dba3298c1bebe734f60d54dad30f7/fra-eng/fra-eng.tei) · [License](extension/dictionary/COPYING)
