# Credits

Every third-party asset used by The Midnight Rotunda, with its source and licence. No brand logos are used anywhere.

## Poly Haven (textures, models, HDRI)

All Poly Haven assets are released under **CC0 1.0** (public domain dedication); attribution is not required but is given here with thanks. https://polyhaven.com/license

| Asset | Type | Used for | Source | Licence |
|---|---|---|---|---|
| smoked_walnut_veneer | texture | Shelving carcasses, wainscot | [polyhaven.com/a/smoked_walnut_veneer](https://polyhaven.com/a/smoked_walnut_veneer) | CC0 1.0 |
| black_walnut_veneer_01 | texture | Shelf boards, desks | [polyhaven.com/a/black_walnut_veneer_01](https://polyhaven.com/a/black_walnut_veneer_01) | CC0 1.0 |
| herringbone_parquet | texture | Wing floors | [polyhaven.com/a/herringbone_parquet](https://polyhaven.com/a/herringbone_parquet) | CC0 1.0 |
| marble_01 | texture | Rotunda floor inlay | [polyhaven.com/a/marble_01](https://polyhaven.com/a/marble_01) | CC0 1.0 |
| marble_tiles | texture | Rotunda floor ring | [polyhaven.com/a/marble_tiles](https://polyhaven.com/a/marble_tiles) | CC0 1.0 |
| plastered_wall | texture | Walls | [polyhaven.com/a/plastered_wall](https://polyhaven.com/a/plastered_wall) | CC0 1.0 |
| white_plaster_02 | texture | Dome and vaults | [polyhaven.com/a/white_plaster_02](https://polyhaven.com/a/white_plaster_02) | CC0 1.0 |
| brown_leather | texture | Book covers (leather) | [polyhaven.com/a/brown_leather](https://polyhaven.com/a/brown_leather) | CC0 1.0 |
| metal_plate | texture | Brass wear (roughness only) | [polyhaven.com/a/metal_plate](https://polyhaven.com/a/metal_plate) | CC0 1.0 |
| Chandelier_02 | model | Rotunda chandeliers | [polyhaven.com/a/Chandelier_02](https://polyhaven.com/a/Chandelier_02) | CC0 1.0 |
| desk_lamp_arm_01 | model | Reading-desk lamps | [polyhaven.com/a/desk_lamp_arm_01](https://polyhaven.com/a/desk_lamp_arm_01) | CC0 1.0 |
| vintage_grandfather_clock_01 | model | Rotunda clock | [polyhaven.com/a/vintage_grandfather_clock_01](https://polyhaven.com/a/vintage_grandfather_clock_01) | CC0 1.0 |
| WoodenTable_02 | model | Reading tables | [polyhaven.com/a/WoodenTable_02](https://polyhaven.com/a/WoodenTable_02) | CC0 1.0 |
| ArmChair_01 | model | Reading chairs | [polyhaven.com/a/ArmChair_01](https://polyhaven.com/a/ArmChair_01) | CC0 1.0 |
| large_castle_door | model | Great doors | [polyhaven.com/a/large_castle_door](https://polyhaven.com/a/large_castle_door) | CC0 1.0 |
| marble_bust_01 | model | Busts in niches | [polyhaven.com/a/marble_bust_01](https://polyhaven.com/a/marble_bust_01) | CC0 1.0 |
| brass_candleholders | model | Desk props | [polyhaven.com/a/brass_candleholders](https://polyhaven.com/a/brass_candleholders) | CC0 1.0 |
| magnifying_glass_01 | model | Desk props | [polyhaven.com/a/magnifying_glass_01](https://polyhaven.com/a/magnifying_glass_01) | CC0 1.0 |
| round_spectacles | model | Desk props | [polyhaven.com/a/round_spectacles](https://polyhaven.com/a/round_spectacles) | CC0 1.0 |
| seadogs_compass | model | Salt & Sorcery prop | [polyhaven.com/a/seadogs_compass](https://polyhaven.com/a/seadogs_compass) | CC0 1.0 |
| dutch_ship_medium | model | Salt & Sorcery centrepiece | [polyhaven.com/a/dutch_ship_medium](https://polyhaven.com/a/dutch_ship_medium) | CC0 1.0 |
| antique_estoc | model | Crowns of Thorn prop | [polyhaven.com/a/antique_estoc](https://polyhaven.com/a/antique_estoc) | CC0 1.0 |
| kite_shield | model | Wings & War prop | [polyhaven.com/a/kite_shield](https://polyhaven.com/a/kite_shield) | CC0 1.0 |
| ornate_medieval_dagger | model | Silk & Shadow prop | [polyhaven.com/a/ornate_medieval_dagger](https://polyhaven.com/a/ornate_medieval_dagger) | CC0 1.0 |
| vintage_oil_lamp | model | Shelf-end lamps | [polyhaven.com/a/vintage_oil_lamp](https://polyhaven.com/a/vintage_oil_lamp) | CC0 1.0 |
| wooden_ladder | model | Library ladders | [polyhaven.com/a/wooden_ladder](https://polyhaven.com/a/wooden_ladder) | CC0 1.0 |
| mantel_clock_01 | model | Desk clock | [polyhaven.com/a/mantel_clock_01](https://polyhaven.com/a/mantel_clock_01) | CC0 1.0 |
| reading_room | hdri | Environment reflections | [polyhaven.com/a/reading_room](https://polyhaven.com/a/reading_room) | CC0 1.0 |

Models are re-packed to GLB (meshopt geometry, WebP textures) by scripts/pack-models.sh; the visual content is unchanged.

## Tools (not shipped)

Blender 5.3 (GPL, Cycles bake), KTX-Software 4.4 (Apache-2.0, KTX2 encoding), glTF-Transform (MIT, meshopt compression). The Basis Universal transcoder in `public/basis/` comes from three.js (Apache-2.0).

## Fonts

| Font | Used for | Source | Licence |
|---|---|---|---|
| Cormorant Garamond | Display type, spine and cover lettering | [@fontsource/cormorant-garamond](https://fontsource.org/fonts/cormorant-garamond) (Christian Thalmann, Catharsis Fonts) | SIL Open Font License 1.1 |
| EB Garamond | Body text in the reader and UI | [@fontsource/eb-garamond](https://fontsource.org/fonts/eb-garamond) (Georg Duffner, Octavio Pardo) | SIL Open Font License 1.1 |

## Made in code for this project (no third-party source)

- Book spines: procedural canvas atlas (bands, tooling, foil, invented titles) - src/world/spineAtlas.ts
- Book covers, endpapers and title pages: drawn in code, including the four genre sigils - src/world/covers.ts
- Architecture (rotunda, balconies, dome, wings, vestibule, doors, catalogue desk): generated geometry - src/world/Architecture.tsx
- Ambient sound (room tone, clock, page turns): synthesised with Web Audio - src/audio/ambience.ts
- All 40 books (titles, authors, hooks and full chapter text) are original to this project. Authors named on the books are invented.
