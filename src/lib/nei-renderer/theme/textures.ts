export const NEI_TEXTURES = {
  gregtechRecipeBackground: "/nei/gregtech/gui/background/nei_single_recipe.png",
  itemSlot: "/nei/modularui/gui/slot/item.png",
  fluidSlot: "/nei/modularui/gui/slot/fluid.png",
  progressBar: (texture: string) => `/nei/gregtech/gui/progressbar/${texture}.png`,
  slot: (kind: string) =>
    kind === "fluid"
      ? "/nei/modularui/gui/slot/fluid.png"
      : "/nei/modularui/gui/slot/item.png",
};
