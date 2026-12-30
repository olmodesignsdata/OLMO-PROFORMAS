/**
 * Referencia para agregar las acciones `browseThirdPartyFolder` y `listFolderImages`
 * a tu Google Apps Script (/exec).
 *
 * Pega estas funciones en tu Apps Script y conéctalas dentro de `doGet(e)` / `doPost(e)`:
 *
 *   if (action === 'browseThirdPartyFolder') {
 *     return jsonOut_(handleBrowseThirdPartyFolder_(e.parameter.folderId || ''));
 *   }
 *   if (action === 'listFolderImages') {
 *     return jsonOut_(handleListFolderImages_(e.parameter.folderId || e.parameter.folderUrl));
 *   }
 */

var THIRD_PARTY_ROOT_FOLDER_NAME_ = 'BASE_DE_DATOS_TERCEROS';

function extractDriveFolderIdFromParam_(raw) {
  var input = String(raw || '').trim();
  if (!input) return '';
  var mFolder = input.match(/\/folders\/([A-Za-z0-9_-]{10,})/);
  if (mFolder && mFolder[1]) return mFolder[1];
  var mQuery = input.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (mQuery && mQuery[1]) return mQuery[1];
  if (/^[A-Za-z0-9_-]{10,120}$/.test(input) && input.indexOf('/') === -1) return input;
  return '';
}

function getOrFindThirdPartyRootFolder_() {
  var matches = DriveApp.getFoldersByName(THIRD_PARTY_ROOT_FOLDER_NAME_);
  if (matches.hasNext()) {
    return matches.next();
  }
  return null;
}

function collectFolderImagesMap_(folder) {
  var files = folder.getFiles();
  var images = {};
  var entries = [];

  while (files.hasNext()) {
    var file = files.next();
    var name = String(file.getName() || '').trim();
    var mime = String(file.getMimeType() || '').toLowerCase();
    var isImageExt = /\.(png|jpe?g|webp|gif|bmp)$/i.test(name);
    if (!isImageExt && mime.indexOf('image/') !== 0) {
      continue;
    }

    var fileId = file.getId();
    var key = name.replace(/\.[^/.]+$/, '').trim().toLowerCase();
    var url = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w400';

    if (key) {
      images[key] = url;
    }
    entries.push({
      key: key,
      name: name,
      fileId: fileId,
      mimeType: mime,
      url: url,
    });
  }

  return { images: images, files: entries };
}

function buildThirdPartyBreadcrumbs_(folder, rootId) {
  var crumbs = [];
  var cursor = folder;
  var guard = 0;
  while (cursor && guard < 12) {
    guard++;
    var cid = cursor.getId();
    crumbs.unshift({ id: cid, name: cursor.getName() });
    if (cid === rootId) break;
    var parents = cursor.getParents();
    if (!parents.hasNext()) break;
    cursor = parents.next();
  }
  return crumbs;
}

function handleBrowseThirdPartyFolder_(rawFolderId) {
  try {
    var rootFolder = getOrFindThirdPartyRootFolder_();
    if (!rootFolder) {
      return {
        ok: false,
        error: 'No se encontró la carpeta raíz "' + THIRD_PARTY_ROOT_FOLDER_NAME_ + '" en Google Drive.',
      };
    }

    var rootId = rootFolder.getId();
    var cleanId = extractDriveFolderIdFromParam_(rawFolderId);
    var targetFolder = cleanId ? DriveApp.getFolderById(cleanId) : rootFolder;
    var targetId = targetFolder.getId();
    var isRoot = targetId === rootId;

    var parentFolderId = null;
    if (!isRoot) {
      var parents = targetFolder.getParents();
      parentFolderId = parents.hasNext() ? parents.next().getId() : rootId;
    }

    var subIter = targetFolder.getFolders();
    var folders = [];
    while (subIter.hasNext()) {
      var sub = subIter.next();
      folders.push({
        id: sub.getId(),
        name: sub.getName(),
        url: sub.getUrl(),
      });
    }
    folders.sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });

    var media = collectFolderImagesMap_(targetFolder);
    var breadcrumbs = buildThirdPartyBreadcrumbs_(targetFolder, rootId);

    return {
      ok: true,
      isRoot: isRoot,
      rootFolderId: rootId,
      currentFolderId: targetId,
      currentFolderName: targetFolder.getName(),
      parentFolderId: parentFolderId,
      breadcrumbs: breadcrumbs,
      folders: folders,
      count: media.files.length,
      images: media.images,
      files: media.files,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'Error al navegar "' + THIRD_PARTY_ROOT_FOLDER_NAME_ + '": ' + String(err),
    };
  }
}

function handleListFolderImages_(folderUrlOrId) {
  var folderId = extractDriveFolderIdFromParam_(folderUrlOrId);
  if (!folderId) {
    return {
      ok: false,
      error: 'Falta un ID o enlace válido de carpeta de Google Drive.',
    };
  }

  try {
    var folder = DriveApp.getFolderById(folderId);
    var media = collectFolderImagesMap_(folder);
    return {
      ok: true,
      folderId: folderId,
      folderName: folder.getName(),
      count: media.files.length,
      images: media.images,
      files: media.files,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'No se pudo acceder a la carpeta de Google Drive (' + folderId + '): ' + String(err),
    };
  }
}
