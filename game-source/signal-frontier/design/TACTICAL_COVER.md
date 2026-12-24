# Предел сигнала · обложка «Тактический пиксель»

Обложку создал встроенный генератор изображений. Она служит фоном меню. Логотип, движущиеся корабли и огни станции отрисовываются отдельно. Меню использует две копии одного кадра с отношением сторон 2∶1, чтобы координаты огней совпадали при смене ориентации.

| Использование | Файл в проекте | Размер |
| --- | --- | --- |
| Основное изображение | [orbit.webp](../src/assets/menu/tactical/orbit.webp) | 1774 × 887 |
| Телефоны в портретной ориентации | [orbit-compact.webp](../src/assets/menu/tactical/orbit-compact.webp) | 1152 × 576 |

На интерактивном поле и в интерфейсе используются отдельные оригинальные спрайты. Их исходники находятся в [art](../art/).

## Запрос к генератору

```text
Use case: stylized-concept. A finished widescreen 2:1 full-bleed pixel art title-screen background illustration for an original tactical sci-fi game. No typography or UI in the image.
Compose for a title overlay on the LEFT. The left 40 percent is quiet, deeply shadowed, almost-black midnight-blue sky with a few exquisitely placed stars and very faint distant silhouettes along the low horizon. No framing, no border. Put all focal action on the RIGHT. A lone reconnaissance officer stands on an elevated weathered metal landing deck in the RIGHT third, seen mostly from the back in three-quarter view looking LEFT at a signal spire across a deep gap. Distinct silhouette, an original small athletic human in ivory white segmented ceramic space armor over a charcoal flexible suit, broad pale shoulder plates, deep navy full helmet with ivory crown, a thin mint-cyan illuminated visor seen in profile, short burnt-orange neck scarf streaming out to the RIGHT, compact white communications pack with teal status LEDs, holding a short carbine lowered. Real proportions, full body large enough to have wonderful hand-crafted pixel detail, helmet at x=79%, y=34%, boots y=84%. The nearer deck is blue-black plasteel, inset amber and mint runway lights with pixel reflections, a few diagonal industrial stripes, cables and a low rail.
Beyond him, an awe-inspiring, layered orbital dock complex bathed in blue and lavender atmospheric perspective. Fine lit windows and intricate machinery clustered along projecting bridges reach into the gulf. The main slim communications tower with a glowing cyan antenna is at x=59%, y=40%. Above, the blue curved rim of an enormous nearby azure planet and a broken ring-shaped megastructure sweep up into the top right of the starry sky. Delicate clear space for passing ships above the skyline. A sliver of warm warm apricot light breaks above a distant horizon behind the spire. The hero is rim-lit against it. Tranquil epic scale, quiet anticipation, indigo night with icy aquamarine highlights and restrained amber accents.
Style is masterful, intentional, classic 2D pixel art game key art with crisp stepped edges, clean square pixel clusters, shaped bands of light, sparse controlled dithering, intricate 32-bit console era science fiction. Authentic graphic pixel art on a uniform grid at approximately 680x340 native resolution, enlarged with nearest neighbor. No airbrushing, no photorealism, no smooth 3D render, no neon grids. High craftsmanship and clear readable silhouettes. No text of any kind, letters, insignia, titles, logos or watermark.
```
