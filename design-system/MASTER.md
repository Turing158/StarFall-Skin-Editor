# SFSE · StarFall Skin Editor Design System

## Sources

- UI UX Pro Max informs the editor layout, keyboard focus, and interaction feedback.
- The custom Minecraft Overworld theme uses stone panels (#2c312c), grass-green actions (#b0de75), and warm gold focus indicators (#ffe19d). Theme tokens live in `src/theme.css`. The pixel forest belongs in the header banner. The 3D viewport has a solid gray-green background (#3a453c), with an independent pixel grid on the model.
- `src/components/pixelFrames.ts` samples a circle on a square grid for both edges of each frame. Panels use 4 px cells and controls use 3 px cells.
- The user requires hover and press animations without moving controls, and full animations when expanding/collapsing the library and hiding/restoring the inspector. Do not add reduced-motion overrides.

## Layout

Use a compact header for branding, a text-labeled changelog button, and a GitHub icon linking to the project repository. The changelog opens a native modal dialog with a fixed title and current version above independently scrollable Markdown release notes. Keep the button text visible on mobile, trap focus while open, support Escape/backdrop dismissal, and return focus to the opener. Place PNG export to the right of the canvas mode tabs and import in the skin library. Keep the introduction compact and give the editor the main area. On desktop, use a tool rail, canvas, and inspector. On mobile, use horizontal tools, a canvas, and a two-column inspector. Open keyboard help from the tool rail.

The three-line button below keyboard help toggles the skin library. On desktop, add the inspector's width to the tool rail and hide the inspector; replace the drawing tools, view control, and history with selectable skin rows. Keep keyboard help and the library toggle available at the bottom. On mobile, show the library above the canvas. Skin rows use pixelated character previews, truncated names, model details, and a checkmark for the current selection. Bound the list height and scroll within it.

The tool rail also offers a 12-swatch skin palette and shadow/highlight brushes. Open the skin palette beside the desktop rail or below the mobile trigger, constrained to the viewport. Skin swatches show names and a selection check. Selecting shadow or highlight replaces the inspector's color section with the tool's description, percentage, and opacity slider; it does not open a popover. Each shading tool retains its own 1%–99% opacity, initially 20%. Selecting another drawing tool restores the color picker. Mobile drawing tools use a four-column, two-row grid with history and the library toggle alongside. The skin palette focuses its first relevant control, dismisses on outside interaction, and returns focus to the trigger on Escape or explicit close.

Pencil, fill, and the skin brush retain separate colors. Their pixel icons display each stored color inside a dark outline. Selection uses the button border and pressed state. The inspector labels which tool owns its color. Sampling updates the most recently selected color tool. Choosing a skin swatch activates the skin brush and preserves the pencil and fill colors.

The color picker includes a vertical 0%–100% opacity slider over a checkerboard to the right of the saturation/value field, aligned to its height, with 100% at the top and 0% at the bottom. Keep the editable percentage beside HEX and both controls available at every breakpoint. The swatch previews alpha over a checkerboard. Each color tool retains its own RGBA color; RGB edits and skin presets preserve alpha, and eyedropping preserves the exact sampled alpha byte. Color strokes replace pixel RGBA without accumulating opacity. Render partial transparency in both canvas modes.

Below the picker, show only recent-color swatches in a wrapping flex row, without tabs, a heading, descriptions, save actions, or an empty placeholder. Pencil, brush, line, and fill each retain their own 12 distinct RGBA values after a confirmed adjustment, eyedrop, or changed stroke. Skin and hair tools never record colors or show this row. Eyedrops belong to the last selected color tool. Swatches have checkerboards, compact 32px square targets separated by 6px gaps, exact HEX/opacity accessible labels, and a scaled selection check. Each tool's history persists locally across projects; show an inline message if storage fails. Legacy shared histories have no tool attribution, so leave their stored data intact and start separate histories.

The pencil slot opens a drawing-mode popover with pencil, square brush, and straight line choices. Keep a visible dropdown indicator and selected state; focus the selected choice on open and restore trigger focus on Escape or selection. Brush and line share the pencil color and a 1–16 px inspector slider (default 3 px). Pencil remains 1 px. Both canvas cursors show the clipped footprint; line previews stay separate from saved pixels until release. Keep the existing three-column mobile tool grid.

## Interaction

- Place symmetry controls at the bottom of the model section, below body parts: a compact switch matching the arm-model switch beside the part-mirror dialog button. Keep the visible symmetry label inside the switch, expose its state with `aria-checked`, and omit the separate description. Use a muted thumb when off, green when on, and at least 44px targets on touch screens. The dialog labels source and layer scope, shows direction and overwrite behavior, and restores opener focus when closed. Keep its heading fixed and scroll its form on short screens. On desktop, scroll the inspector independently so changing tools does not move the drawing surface.

- Skin rows expose a context menu through right-click or Shift+F10: edit opens the target and closes the library, export downloads its PNG without changing the active skin, and delete asks for confirmation. Use the existing pixel frames, 220ms opening animation and hover feedback. Position the menu within the viewport, support arrow keys and Escape, and return focus to its row on dismissal. Deleting the current skin selects a remaining skin; deleting the last creates a blank skin.
- Hover: 190ms background, color, border, shadow, and brightness transitions.
- Press: 90ms brightness and inset shadow feedback, without moving or resizing controls.
- Selection: 220ms color and border state changes; expose pressed state to assistive technology.
- Library layout: 360ms `cubic-bezier(0.22, 1, 0.36, 1)` for rail width, inspector width, and the disappearing gutter, with 220ms content fades. Keep both panels mounted; immediately make hidden controls inert, and finish visual hiding after the transition. CSS transitions reverse from the current position on rapid toggles. On mobile, animate library and inspector height instead of width.
- Dialogs: 220ms opacity; alerts: 180ms opacity. No entrance translations.
- Do not animate the model automatically. Camera movement happens only in response to user commands.
- Open action preview from a text-labeled button beside the canvas grid control. Use an independent modal with a square preview, explicit play/pause and seek controls, and a fixed PNG export footer. Start paused, including when changing actions. Present the full skin with independent outer-layer and pedestal toggles. Keep the checkerboard behind transparent previews out of exported images. Use at least 44px controls, native labeled inputs, keyboard camera presets and zoom buttons, and scroll the content on small or short screens. Restore editor focus on close.

## Typography and assets

Headings use a local Fusion Pixel subset. Body text uses DejaVu Sans and Noto Sans SC, with system fallbacks for user-entered names. Keep font licenses with the assets. Drawing tools use 16 × 16 pixel sprites. Utility actions use Lucide outlines with square stroke ends. Generate skin thumbnails from each saved skin's pixels.

## Verification

Check 375, 768, 1024, and 1440px widths for horizontal overflow. Exercise both Canvas modes, modal keyboard focus, export/import, refresh recovery, hidden layers, and body-part isolation. Confirm that interactive controls retain visible focus, hover, and press feedback.
