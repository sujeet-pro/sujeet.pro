# Prompt templates

Replace `<…>`. Keep the same composition sentence across themes and layouts; change only lighting, palette and framing.

## Cover (Nano Banana)

```text
<Scene that explains the idea: recognisable objects, how they connect, camera angle, 3-5 sentences>. Rendered as <a flat vector explainer illustration | a warm storybook illustration>, plain uncluttered background, strong contrast. Light version: <soft daylight, airy, pale warm palette>. No text, no letters, no numbers, no logos.
```

Dark variant, with the light image in `image_paths`:

```text
Same composition, objects and camera as the reference image. Change only the lighting and palette to night: <low-key, deep charcoal, one warm lamp>. No text, no letters.
```

Mobile (1:1), with the desktop image in `image_paths`:

```text
Same scene and style as the reference image, recomposed for a square frame with the main subject centred and fully visible. No text.
```

## Thumbnail

```text
The <subject> from the reference image as one bold, centred form filling about half the frame, with very little detail. Same style and palette. No text.
```

## Social

```text
<Scene placed in the right half | lower half>, leaving calm space for the title. Bold heavy sans-serif title "<TITLE>" at the <top left>, with the words "<HIGHLIGHT>" in <accent colour>. <Small pill label "<KICKER>" above the title.> Small footer "<FOOTER>" at the bottom left. All text well inside the frame with generous margins. No other text anywhere.
```

For `og.jpg` add: `Keep all text away from the top and bottom edges.`

## Figure art

```text
<One idea as a simple scene or labelled objects, 3-7 elements>. Flat, uniform background of exactly <#FAFAFA light | #1E1E1E dark>, filling every edge. Labels "<A>", "<B>", "<C>" in <#1E1E1E | #ECECEC>. No other text.
```

## ComfyUI (Krea2 turbo)

```text
A large microphone stands on the left. A sound waveform of tall and short bars flows from it into a wide funnel in the middle. Out of the funnel comes a clean sheet with three thick solid bars on the right. Flat vector explainer illustration, plain very light background, strong contrast. There are no people and no text.
```
