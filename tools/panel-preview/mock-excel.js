// Remplace spinal-env-viewer-plugin-excel-manager-service dans le banc de prévisualisation :
// même sortie que convertExcelToJson ({ feuille: [ { en-tête: valeur } ] }), via le build navigateur d'exceljs.
import ExcelJS from "exceljs/dist/exceljs.min.js";

export default {
  async convertExcelToJson(file) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const result = {};
    wb.eachSheet((sheet) => {
      const headers = {};
      sheet.getRow(1).eachCell((c, col) => (headers[col] = String(c.value)));
      result[sheet.name] = [];
      sheet.eachRow((row, i) => {
        if (i === 1) return;
        const o = {};
        for (const col in headers) o[headers[col]] = row.getCell(Number(col)).value;
        result[sheet.name].push(o);
      });
    });
    return result;
  },
};
