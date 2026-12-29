/**
 * What the site knows of one app. It stands in this folder because it is what the apps
 * and Prism agree on.
 */
export type Room = {
  /** In the address of the app's page, and in the names of the styles: a-z, 0-9 and dashes. */
  id: string;
  name: string;
  /** One sentence about the app. */
  sentence: string;
  /** The colour that fills the room, as #rrggbb. */
  ground: string;
  /** The colour of the text on it, as #rrggbb. */
  text: string;
};
