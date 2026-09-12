/** The shape of one thing the home-page assistant knows. */
export interface HelpTopic {
  /** Stable id — the React key, and what the tests name. */
  id: string;
  /** The question the way a person would ask it. Shown as the answer's heading. */
  question: string;
  /** One or two plain sentences. No jargon the app itself does not use. */
  answer: string;
  /** The page that does the thing, when there is a page for it. */
  href?: string;
  /** What the link says. Defaults to "Open" when a href is set without one. */
  linkLabel?: string;
  /** Words someone might type that the question itself does not contain. */
  keywords: string[];
  /** The page exists, the controls do not. */
  status?: "coming-soon";
}
