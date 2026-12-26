/**
 * Deploy this in script.google.com on the client's Google Account (or a dedicated Gmail with free Drive space):
 * 1. Go to https://script.google.com -> New Project -> Paste this code
 * 2. Click Deploy -> New deployment -> Type: Web app
 * 3. Execute as: Me | Who has access: Anyone
 * 4. Copy the Web App URL and add to .env as:
 *    WHOLESALE_BILLS_APPS_SCRIPT_URL=https://script.google.com/macros/s/.../exec
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var rootName = data.folderName || 'Annamaliyar_Oil_Store_Bills';
    var subName = data.subFolder || 'General';
    var fileName = data.fileName || ('Bill_' + new Date().getTime() + '.jpg');
    var mimeType = data.mimeType || 'image/jpeg';

    var rootIter = DriveApp.getFoldersByName(rootName);
    var rootFolder = rootIter.hasNext() ? rootIter.next() : DriveApp.createFolder(rootName);

    var subIter = rootFolder.getFoldersByName(subName);
    var subFolder = subIter.hasNext() ? subIter.next() : rootFolder.createFolder(subName);

    var blob = Utilities.newBlob(Utilities.base64Decode(data.fileBase64), mimeType, fileName);
    var file = subFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      fileId: file.getId(),
      fileUrl: file.getUrl(),
      folderUrl: subFolder.getUrl()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
