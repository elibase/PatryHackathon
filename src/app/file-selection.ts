export function checkSelection(files: ArrayLike<{ name: string }>): string {
  if (files.length !== 1) return "Choose one workbook at a time.";
  return /.+\.xlsx$/i.test(files[0].name) ? "" : "Choose an Excel workbook ending in .xlsx.";
}
