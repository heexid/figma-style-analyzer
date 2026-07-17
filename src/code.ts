// Runs inside Figma's plugin sandbox (no DOM, no fetch).
// Its only jobs: track selection, pull image bytes out of the selected node,
// and hand them to the UI iframe (src/ui.html), which does the actual network call.

figma.showUI(__html__, { width: 360, height: 520 });

type SelectionInfo = {
  totalSelected: number;
  imageNodeNames: string[]; // names of selected nodes that actually have an image fill
};

function nodeHasImageFill(node: SceneNode): boolean {
  return (
    "fills" in node &&
    Array.isArray(node.fills) &&
    (node.fills as readonly Paint[]).some((f) => f.type === "IMAGE")
  );
}

function getSelectionInfo(): SelectionInfo {
  const selection = figma.currentPage.selection;
  const imageNodes = selection.filter(nodeHasImageFill);
  return {
    totalSelected: selection.length,
    imageNodeNames: imageNodes.map((n) => n.name),
  };
}

function broadcastSelection() {
  figma.ui.postMessage({ type: "selection-change", payload: getSelectionInfo() });
}

figma.on("selectionchange", broadcastSelection);
broadcastSelection();

figma.ui.onmessage = async (msg: { type: string; payload?: any }) => {
  if (msg.type === "get-image-bytes") {
    const selection = figma.currentPage.selection;
    const imageNodes = selection.filter(nodeHasImageFill);

    if (imageNodes.length === 0) {
      figma.ui.postMessage({
        type: "error",
        payload: "None of the selected layers have an image fill. Select frames/rectangles with photo or illustration fills.",
      });
      return;
    }

    const images: { name: string; bytes: number[] }[] = [];

    for (const node of imageNodes) {
      const imageFill = (node.fills as readonly Paint[]).find(
        (f) => f.type === "IMAGE"
      ) as ImagePaint | undefined;

      if (!imageFill || !imageFill.imageHash) continue;

      try {
        const image = figma.getImageByHash(imageFill.imageHash);
        const bytes = await image.getBytesAsync();
        // Uint8Array can't cross postMessage reliably as a typed array in all contexts,
        // so send a plain array of numbers; ui.html rebuilds the Uint8Array per image.
        images.push({ name: node.name, bytes: Array.from(bytes) });
      } catch (e) {
        // Skip a single bad image rather than failing the whole batch.
        continue;
      }
    }

    if (images.length === 0) {
      figma.ui.postMessage({ type: "error", payload: "Couldn't read bytes from any selected image." });
      return;
    }

    figma.ui.postMessage({ type: "image-bytes", payload: images });
  }

  if (msg.type === "resize" && msg.payload) {
    figma.ui.resize(msg.payload.width, msg.payload.height);
  }

  if (msg.type === "notify" && msg.payload) {
    figma.notify(msg.payload);
  }
};
