// Security and utility functions for Electron main process

const path = require('path');
const fs = require('fs');

/**
 * Sanitize and validate file paths to prevent directory traversal attacks
 * For user-selected files, we allow them but still normalize the path
 */
function sanitizeFilePath(filePath, allowedBaseDir) {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Invalid file path');
  }

  // Normalize path to prevent directory traversal
  let normalizedPath = path.normalize(filePath);
  
  // Check for directory traversal patterns
  if (normalizedPath.includes('..') || normalizedPath.includes('//')) {
    throw new Error('Invalid file path: directory traversal detected');
  }

  // Resolve to absolute path
  const resolvedPath = path.resolve(normalizedPath);
  const baseDir = path.resolve(allowedBaseDir);

  // For files in user data directory, enforce strict checking
  // For user-selected files (outside userData), we allow them but validate they exist
  if (resolvedPath.startsWith(baseDir)) {
    // File is in allowed directory - strict check
    return resolvedPath;
  } else {
    // File is outside userData (user-selected) - allow but validate it exists
    // This allows users to select files from their Documents, Desktop, etc.
    if (!fs.existsSync(resolvedPath)) {
      throw new Error('File does not exist');
    }
    return resolvedPath;
  }
}

/**
 * Validate contact ID format
 */
function validateContactId(contactId) {
  if (!contactId || typeof contactId !== 'string') {
    return false;
  }

  // WhatsApp contact IDs typically contain @c.us or @g.us
  if (!contactId.includes('@')) {
    return false;
  }

  // Check for suspicious patterns
  if (contactId.includes('..') || contactId.includes('//')) {
    return false;
  }

  return true;
}

/**
 * Validate message content
 */
function validateMessageContent(content, maxLength = 4096) {
  if (typeof content !== 'string') {
    return { valid: false, error: 'Message content must be a string' };
  }

  if (content.length > maxLength) {
    return { valid: false, error: `Message content exceeds maximum length of ${maxLength} characters` };
  }

  // Check for null bytes
  if (content.includes('\0')) {
    return { valid: false, error: 'Message content contains invalid characters' };
  }

  return { valid: true };
}

/**
 * Validate message item structure
 */
function validateMessageItem(message) {
  if (!message || typeof message !== 'object') {
    return { valid: false, error: 'Invalid message item' };
  }

  if (!['text', 'image', 'video', 'audio', 'file'].includes(message.type)) {
    return { valid: false, error: 'Invalid message type' };
  }

  if (message.type === 'text') {
    const contentValidation = validateMessageContent(message.content);
    if (!contentValidation.valid) {
      return contentValidation;
    }
  } else {
    // For media messages, require either filePath or base64Data
    if (!message.filePath && !message.base64Data) {
      return { valid: false, error: 'Media message requires file path or base64 data' };
    }

    // Validate file path if provided
    if (message.filePath) {
      try {
        if (!fs.existsSync(message.filePath)) {
          return { valid: false, error: 'File does not exist' };
        }
      } catch (error) {
        return { valid: false, error: 'Invalid file path' };
      }
    }

    // Validate base64 data if provided
    if (message.base64Data) {
      if (typeof message.base64Data !== 'string') {
        return { valid: false, error: 'Base64 data must be a string' };
      }
      // Basic base64 validation
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(message.base64Data)) {
        return { valid: false, error: 'Invalid base64 data format' };
      }
    }
  }

  return { valid: true };
}

/**
 * Validate array of contact IDs
 */
function validateContactIds(contactIds, maxCount = 1000) {
  if (!Array.isArray(contactIds)) {
    return { valid: false, error: 'Contact IDs must be an array' };
  }

  if (contactIds.length === 0) {
    return { valid: false, error: 'At least one contact ID is required' };
  }

  if (contactIds.length > maxCount) {
    return { valid: false, error: `Maximum ${maxCount} contacts allowed per batch` };
  }

  for (const contactId of contactIds) {
    if (!validateContactId(contactId)) {
      return { valid: false, error: `Invalid contact ID: ${contactId}` };
    }
  }

  return { valid: true };
}

/**
 * Sanitize string input to prevent injection attacks
 */
function sanitizeString(input, maxLength = 1000) {
  if (typeof input !== 'string') {
    return '';
  }

  // Remove null bytes
  let sanitized = input.replace(/\0/g, '');

  // Truncate if too long
  if (sanitized.length > maxLength) {
    sanitized = sanitized.substring(0, maxLength);
  }

  return sanitized;
}

/**
 * Create backup of database
 */
function createDatabaseBackup(dbPath, backupDir) {
  try {
    // Ensure backup directory exists
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `whatsapp-automation-backup-${timestamp}.db`;
    const backupPath = path.join(backupDir, backupFileName);

    // Copy database file
    fs.copyFileSync(dbPath, backupPath);

    return backupPath;
  } catch (error) {
    throw new Error(`Failed to create backup: ${error.message}`);
  }
}

/**
 * Get file size in MB
 */
function getFileSizeMB(filePath) {
  try {
    const stats = fs.statSync(filePath);
    return stats.size / (1024 * 1024);
  } catch (error) {
    return 0;
  }
}

/**
 * Validate file size
 */
function validateFileSize(filePath, maxSizeMB) {
  const sizeMB = getFileSizeMB(filePath);
  if (sizeMB > maxSizeMB) {
    return { valid: false, error: `File size (${sizeMB.toFixed(2)}MB) exceeds maximum (${maxSizeMB}MB)` };
  }
  return { valid: true };
}

module.exports = {
  sanitizeFilePath,
  validateContactId,
  validateMessageContent,
  validateMessageItem,
  validateContactIds,
  sanitizeString,
  createDatabaseBackup,
  getFileSizeMB,
  validateFileSize,
};

