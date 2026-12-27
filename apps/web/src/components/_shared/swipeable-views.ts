import SwipeableViewsImport from 'react-swipeable-views';

// Some production bundlers expose the CommonJS namespace as the default import.
// Keep the component usable in both that build and the regular development build.
const SwipeableViews = typeof SwipeableViewsImport === 'object' && SwipeableViewsImport !== null && 'default' in SwipeableViewsImport
  ? (SwipeableViewsImport as unknown as { default: typeof SwipeableViewsImport }).default
  : SwipeableViewsImport;

export default SwipeableViews;
