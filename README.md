
**Your handnote in your note**

Work through equations by hand, draw a diagram, or combine text and images beside your Markdown. Move around the canvas without extending the note's visible drawing area.
Demo
<img width="831" height="569" alt="image" src="https://github.com/user-attachments/assets/2dc90b38-a6f3-43ea-84f6-8150a5068739" />

Quick demo:


<img width="1920" height="1080" alt="723493595-90caafc4-614a-4451-843d-f58fb666495c (1)" src="https://github.com/user-attachments/assets/e366e911-7a8b-4e87-b27b-38bd46b68d8b" />




Get started
1. Open a note and place your cursor where you want to draw.
2. Open the Command palette and run Insert handwriting board. You can also right-click in the editor and choose the same command.
3. Use Live Preview or Reading view to see the canvas.
4. Pick a tool and start drawing.

What you can do
- Write anywhere: use an infinite canvas with pan and zoom.
- Draw: use a pen, highlighter, stroke eraser, and adjustable colors and line widths.
- Add shapes: draw lines, arrows, rectangles, circles, and more.
- Add text: choose from 12 fonts, use bold or italic, and move text boxes freely.
- Edit groups: select several objects, move or delete them together, and undo changes.
- Change the paper: choose blank, lined, square, or dotted backgrounds with light, dark, or custom colors.
- Import and share: add images or content from other notes, then export PNG, JPEG, SVG, or editable JSON.


<img width="782" height="494" alt="image" src="https://github.com/user-attachments/assets/399d49b1-86c1-4cf7-b393-d3a41b4f59e7" />

Your drawing saves automatically. Use Expand for a larger editor and Fit to bring your drawing into view.
Want a separate handwriting note?
Run New handwriting page from the Command palette.


<img width="587" height="250" alt="image" src="https://github.com/user-attachments/assets/cdb15adb-bd11-4749-ab94-d52cd9357785" />



Essential controls


| To… | Do this |
| --- | --- |
| Select several objects | Choose **Pointer**, then left-drag a selection box from empty paper. |
| Add or remove an object from the selection | **Shift-click** it with Pointer. |
| Move selected objects | Drag one of the selected objects. |
| Delete selected objects | Press **Delete** or **Backspace** while the canvas has focus. |
| Move around the canvas | Hold the **right mouse button** and drag, with any tool. |
| Zoom | Hold **Ctrl/Cmd** and scroll, or use the zoom buttons. |
| Edit existing text | **Double-click** it. |


Click empty paper with Pointer to clear the selection. The eraser removes whole ink or shape strokes; use Pointer and Delete for text and images.

Canvas shortcuts: Undo with Ctrl/Cmd+Z. Redo with Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y.
Add and format text
Choose Text, click empty paper, and type or paste. Pick a font, size, color, B, or I, then click outside to save.

Drag an existing text object to move it. While editing, you can drag its border to move it or its resize handle to change the wrapping width.

Use Ctrl/Cmd+B for bold and Ctrl/Cmd+I for italic while editing. Formatting applies to the whole text box.
Change the paper
Click Paper to choose a background, grid spacing, and colors. Click Paper again or click outside to close the menu.

You can customize the paper without changing Obsidian's global theme.
Import and export
- Import → From computer: add supported images, text, Markdown, or Handnote JSON.
- Import → From another note: copy text, drawings, or supported embedded images from another note in your vault.
- Paste: paste text or supported images into the focused canvas.
Imports create copies and leave the source files unchanged.

To export, choose a format and click Export:
Format	Best for
PNG / JPEG	Sharing your drawing as an image.
SVG	Sharing a scalable vector drawing.
JSON	Keeping an editable copy to import into Handnote.


Exports include all drawing content, including objects outside the current view.
<details>
<summary>Storage, privacy, and limitations</summary>Where your work is saved
Drawings are stored in the note as JSON inside a windie-ink fenced block. Imported images are embedded in that data and can increase the note's size.

If you disable Handnote, the drawing data stays in the note. Export an image or SVG to share your work with people who do not use the plugin.
Privacy and local settings
No account, API key, or external service is required.

Preferences, camera position, in-progress text, and recovery drafts are stored locally on the current device and do not travel with the Markdown note. Undo/redo history may reset after a reload or external note change. Keep regular vault backups for long-term recovery.
Current limits
- Desktop mouse and keyboard input only; touch-only drawing is not supported.
- Use Live Preview or Reading view for graphical editing. Source mode shows the stored drawing data.
- Zoom ranges from 1% to 1600%.
- Formatting applies to a whole text box, rather than individual words.
- Font availability depends on your device; unavailable fonts use fallbacks. SVG text may look different on another device.
- Large drawings and embedded images can affect performance. Raster exports may reduce resolution to stay within size limits.
</details><details>
<summary>Manual installation</summary>
1. Download main.js, manifest.json, and styles.css from the same release.
2. Place them in your vault's .obsidian/plugins/handnote/ folder.
3. Restart Obsidian and enable Handnote in Settings → Community plugins.
To update, replace the plugin files and disable/re-enable Handnote.
</details>Feedback
Found a bug? Open an issue with your Obsidian version, operating system, steps to reproduce, and expected versus actual behavior. Add a screenshot or small example when useful.
License
See LICENSE for the license terms.
