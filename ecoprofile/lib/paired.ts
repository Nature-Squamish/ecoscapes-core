// In short: Reads a two-measure class's label ("Low Resilience/Med Criticality")
// into its halves. Its own file so the page's script doesn't load the template
// reader with it.

/** A two-measure class's halves, each a level (0 low, 1 moderate, 2 high) and a name: "Low
 *  resilience, high criticality" or "Low Resilience/Med Criticality" (med is
 *  moderate). Null when it isn't one. */
export function paired(label: string) {
  const m = label.match(/^(low|med|moderate|high)\s+([^,/]+?)\s*[,/]\s*(low|med|moderate|high)\s+(.+)$/i);
  if (!m) return null;
  const level = (s: string) => ['low', 'moderate', 'high'].indexOf(s.toLowerCase() === 'med' ? 'moderate' : s.toLowerCase());
  return { x: level(m[1]), xName: m[2], y: level(m[3]), yName: m[4] };
}
