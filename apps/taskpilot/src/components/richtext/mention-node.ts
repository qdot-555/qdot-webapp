import Mention from "@tiptap/extension-mention";
import { mergeAttributes } from "@tiptap/react";

/**
 * Mention node that serializes to our storage format:
 *   <span data-mention data-type="member|customer" data-id="<uuid>">@Label</span>
 * and parses the same back into a node when loading existing content.
 */
export const MentionNode = Mention.extend({
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-id"),
        renderHTML: (attrs) => (attrs.id ? { "data-id": attrs.id } : {}),
      },
      type: {
        default: "member",
        parseHTML: (el) => el.getAttribute("data-type"),
        renderHTML: (attrs) => (attrs.type ? { "data-type": attrs.type } : {}),
      },
      label: {
        default: null,
        parseHTML: (el) => (el.textContent ?? "").replace(/^@/, ""),
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-mention]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes({ "data-mention": "" }, HTMLAttributes),
      `@${node.attrs.label ?? ""}`,
    ];
  },

  renderText({ node }) {
    return `@${node.attrs.label ?? ""}`;
  },
});
