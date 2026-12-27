import { HoverControls } from 'src/components/editor/components/toolbar/block-controls';

import { SelectionToolbar } from './selection-toolbar/SelectionToolbar';
import { MobileEditorToolbar } from './MobileEditorToolbar';

function Toolbars ({ readOnly }: { readOnly: boolean }) {
  return (
    <>
      <SelectionToolbar />
      <HoverControls />
      <MobileEditorToolbar readOnly={readOnly} />
    </>
  );
}

export default Toolbars;
