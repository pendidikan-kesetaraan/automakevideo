/**
 * AutoTube Studio — Google Sheets Bridge (100% Gratis, 0 Google Cloud Console!)
 *
 * Cara pakai (2 menit):
 * 1. Buat Google Sheet baru, beri nama sheet pertama "PublishQueue".
 * 2. Buat baris header (Baris 1):
 *    project_id | title | description | tags | category_id | visibility | video_url | thumbnail_url | status | requested_at
 * 3. Buka Extensions -> Apps Script, tempel seluruh kode ini, klik Save.
 * 4. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin Web App URL (https://script.google.com/macros/s/.../exec) dan tempel di menu Settings AutoTube Studio.
 * 6. Di Zapier (akun GRATIS), buat 1 Zap 2-langkah:
 *    - Trigger: Google Sheets -> New Spreadsheet Row (pilih sheet "PublishQueue")
 *    - Action: YouTube -> Upload Video (map kolom title, description, tags, visibility, video_url)
 */

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("PublishQueue") || ss.getSheets()[0];

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "project_id",
        "title",
        "description",
        "tags",
        "category_id",
        "visibility",
        "video_url",
        "thumbnail_url",
        "status",
        "requested_at"
      ]);
    }

    sheet.appendRow([
      data.project_id || "",
      data.title || "AutoTube Studio Video",
      data.description || "",
      data.tags_csv || (Array.isArray(data.tags) ? data.tags.join(", ") : ""),
      data.category_id || "27",
      data.visibility || "private",
      data.video_url || "",
      data.thumbnail_url || "",
      "QUEUED_FOR_ZAPIER",
      data.requested_at || new Date().toISOString()
    ]);

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        queued_row: sheet.getLastRow(),
        message: "Baris publish berhasil ditambahkan ke Google Sheets untuk Zapier YouTube Upload."
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: "AutoTube Studio Google Sheets Bridge" })
  ).setMimeType(ContentService.MimeType.JSON);
}
