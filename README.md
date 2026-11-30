Handnote for Obsidian
Your handnote in your note

Work through equations by hand, draw a diagram, or combine text and images beside your Markdown. Move around the canvas without extending the note's visible drawing area.
Demo
<img width="831" height="569" alt="image" src="https://github.com/user-attachments/assets/2dc90b38-a6f3-43ea-84f6-8150a5068739" />

Quick demo:

https://github.com/user-attachments/assets/90caafc4-614a-4451-843d-f58fb666495c


- Infinite canvas: write in all directions, pan independently of selection, and zoom around your cursor.
- Drawing tools: pen, highlighter, stroke eraser, ink colors, and adjustable stroke width.
- Shapes: lines, arrows, rectangles, ellipses, circles, triangles, and diamonds.
- Editable text: movable text boxes with 12 font choices, bold, italic, size, and color.
- Multiple selection: select, move, or delete several objects together, with undo and redo.
- Paper appearance: ruled lines, square grids, dots, or blank paper, with light, dark, and custom colors.
- Images and imports: paste images or text, import local files, or copy content from another note.
- Exports: PNG, JPEG, SVG, and editable Handnote JSON.

Quick start
1. Open a Markdown note and place your cursor where you want to add a canvas.
2. Run Insert handwriting board from the Command palette, or use the editor's right-click menu.
3. Switch to Live Preview or Reading view to interact with the canvas.
4. Choose a drawing tool, a shape, or Text and start working.
Drawing changes save back to the note automatically. Use Save to request a save, Expand for a larger editor, and Fit to bring the drawing into view.

<img width="782" height="494" alt="image" src="https://github.com/user-attachments/assets/399d49b1-86c1-4cf7-b393-d3a41b4f59e7" />

To create a separate handwriting note, run New handwriting page from the Command palette.
<img width="587" height="250" alt="image" src="https://github.com/user-attachments/assets/cdb15adb-bd11-4749-ab94-d52cd9357785" />






Paper and colors
Click Paper to open its options. The menu does not open on hover. Click Paper again, click outside, or press Esc while the menu has focus to close it.

Choose the paper pattern and grid spacing, then select light, dark, or custom colors. Paper settings do not change Obsidian's global theme.

Grid settings are saved with the drawing. Appearance preferences are remembered on the current device.
Import and export
Import → From computer accepts supported images, plain text, Markdown, and Handnote JSON. Import → From another note copies text, a Handnote drawing, or supported embedded images from another note in the same vault.

Imports create independent copies without changing the source note or file. You can also paste text and supported images directly into the focused canvas.
Format	Use
PNG	Share a raster image.
JPEG	Share a raster image in JPEG format.
SVG	Share a vector drawing with text. Font rendering can vary between devices.
JSON	Keep an editable drawing that can be imported into Handnote.


Choose a format and click Export. Image and SVG exports frame the drawing's content, including objects outside the original paper coordinates.
Data and privacy
- Drawing storage: drawings are embedded in Markdown notes as JSON inside a windie-ink fenced block.
- Images: imported images are embedded in the drawing data, so image-heavy drawings increase note size.
- Local operation: no account, API key, or external service is required.
- Device-local state: preferences, camera position, in-progress text, and recovery drafts use local app storage and do not travel with the Markdown note.
- History: undo/redo is kept in memory and may reset after a reload or external note change.
If Handnote is disabled, the stored drawing data remains in the note, but interactive editing is unavailable. Export an image or SVG to share with people who do not use the plugin. Keep normal vault backups for long-term recovery.
Compatibility and limits
- Designed for desktop use with a mouse and keyboard. Touch-only drawing is not supported in this build.
- Graphical editing is available in Live Preview and Reading view. Source mode shows the stored drawing block.
- The canvas has no fixed paper edge. Zoom is currently limited to 1%–1600%.
- Text formatting applies to an entire text box, rather than individual words.
- Large drawings and embedded images can affect performance. Raster exports reduce resolution when necessary to stay within their size limits.
Feedback and bug reports
Open an issue in this repository with your Obsidian version, operating system, steps to reproduce, and expected versus actual behavior. A small example drawing or screenshot can help explain the problem.
License
See LICENSE for this project's license terms.
