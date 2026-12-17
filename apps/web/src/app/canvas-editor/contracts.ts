export type PrintSourceKind = 'field' | 'field-description' | 'database-description' | 'related-description';

export interface PrintFieldSource {
  id: string;
  name: string;
  kind: PrintSourceKind;
  fieldId?: string;
  relationFieldId?: string;
  typeLabel?: string;
  group?: string;
}

export interface PrintSubtableFieldSource {
  id: string;
  name: string;
  source: 'database' | 'local';
}

export interface PrintSubtableSource {
  relationFieldId: string;
  name: string;
  targetName: string;
  fields: PrintSubtableFieldSource[];
}

export interface PrintSourceCatalog {
  fields: PrintFieldSource[];
  subtables: PrintSubtableSource[];
  loading: boolean;
  warning?: string;
}

export interface PrintEditorLabels {
  addField: string;
  addDescription: string;
  addDatabaseDescription: string;
  addSubtable: string;
  addPage: string;
  removePage: string;
  removePageConfirm: string;
  previousPage: string;
  nextPage: string;
  zoomIn: string;
  zoomOut: string;
  fitPage: string;
  noFields: string;
  noSubtableFields: string;
  unavailableSubtable: string;
  availableFields: string;
  rowFields: string;
  descriptions: string;
  relatedTables: string;
  components: string;
  properties: string;
  selectElement: string;
  content: string;
  fontSize: string;
  xPosition: string;
  yPosition: string;
  width: string;
  height: string;
  deleteElement: string;
  addText: string;
  addTable: string;
  tableHeaders: string;
  tableHeadersHelp: string;
  boundHeadersHelp: string;
  tableRows: string;
  tableRowsHelp: string;
  tableRepeatHead: string;
  boundTableHelp: string;
  addImage: string;
  addQrCode: string;
  addBarcode: string;
  addLine: string;
  addRectangle: string;
  addEllipse: string;
  relatedFieldHelp: string;
  uploadImage: string;
  alignment: string;
  verticalAlignment: string;
  alignRight: string;
  alignCenter: string;
  alignLeft: string;
  alignTop: string;
  alignMiddle: string;
  alignBottom: string;
  textColor: string;
  elementColor: string;
  underline: string;
  rotation: string;
  duplicate: string;
  pageSettings: string;
  pagePreset: string;
  pageCustom: string;
  pageWidth: string;
  pageHeight: string;
  pageSizeInvalid: string;
  pageSizeUnavailable: string;
  portrait: string;
  landscape: string;
  arrange: string;
  arrangeHelp: string;
  distributeHorizontal: string;
  distributeVertical: string;
  anchor: string;
  rotatedArrangeUnavailable: string;
  layers: string;
  noLayers: string;
  layerForward: string;
  layerBackward: string;
  layerPage: string;
  layerName: string;
  layerNamePlaceholder: string;
  font: string;
  fontRegular: string;
  fontMedium: string;
  fontSemiBold: string;
  fontBold: string;
  fontLegacy: string;
  assets: string;
  assetsHelp: string;
  addAsset: string;
  removeAsset: string;
  assetError: string;
  tableHeadTextColor: string;
  tableHeadBackgroundColor: string;
  tableBodyTextColor: string;
  tableBodyBackgroundColor: string;
  tableAlternateColor: string;
  tableBorderColor: string;
  tableHeadBorderColor: string;
  tableCellBorderColor: string;
  tableBorderWidth: string;
  tableHeadBorderWidth: string;
  tableCellBorderWidth: string;
  shapeBorderColor: string;
  shapeBorderWidth: string;
  codeBackgroundColor: string;
}
