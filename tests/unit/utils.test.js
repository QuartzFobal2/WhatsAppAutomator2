// Unit tests for electron/utils.js
// Using createRequire to handle CommonJS imports in ESM test file

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// Mock fs for file operations
vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn(),
    statSync: vi.fn(),
  },
  existsSync: vi.fn(),
  statSync: vi.fn(),
}));

// Import utils using require (CommonJS)
const utils = require('../../electron/utils.js');

describe('utils.js', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validateContactId', () => {
    it('should validate correct contact ID', () => {
      expect(utils.validateContactId('5511999999999@c.us')).toBe(true);
      expect(utils.validateContactId('120363123456789012@g.us')).toBe(true);
    });

    it('should reject invalid contact IDs', () => {
      expect(utils.validateContactId(null)).toBe(false);
      expect(utils.validateContactId(undefined)).toBe(false);
      expect(utils.validateContactId('')).toBe(false);
      expect(utils.validateContactId('1234567890')).toBe(false); // No @
      expect(utils.validateContactId('test@c.us/../')).toBe(false); // Directory traversal
      expect(utils.validateContactId('test@c.us//')).toBe(false); // Double slash
    });
  });

  describe('validateMessageContent', () => {
    it('should validate correct message content', () => {
      const result = utils.validateMessageContent('Hello, world!');
      expect(result.valid).toBe(true);
    });

    it('should reject content that is too long', () => {
      const longContent = 'a'.repeat(5000);
      const result = utils.validateMessageContent(longContent, 4096);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('exceeds maximum length');
    });

    it('should reject non-string content', () => {
      const result = utils.validateMessageContent(123);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('must be a string');
    });

    it('should reject content with null bytes', () => {
      const result = utils.validateMessageContent('Hello\0World');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('invalid characters');
    });
  });

  describe('validateMessageItem', () => {
    it('should validate text message', () => {
      const message = {
        id: '1',
        type: 'text',
        content: 'Hello, world!',
      };
      const result = utils.validateMessageItem(message);
      expect(result.valid).toBe(true);
    });

    it('should validate image message with filePath', () => {
      const fs = require('fs');
      fs.existsSync.mockReturnValue(true);
      const message = {
        id: '1',
        type: 'image',
        filePath: '/path/to/image.jpg',
      };
      const result = utils.validateMessageItem(message);
      expect(result.valid).toBe(true);
    });

    it('should validate image message with base64Data', () => {
      const message = {
        id: '1',
        type: 'image',
        base64Data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      };
      const result = utils.validateMessageItem(message);
      expect(result.valid).toBe(true);
    });

    it('should reject invalid message type', () => {
      const message = {
        id: '1',
        type: 'invalid',
        content: 'Hello',
      };
      const result = utils.validateMessageItem(message);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Invalid message type');
    });

    it('should reject media message without filePath or base64Data', () => {
      const message = {
        id: '1',
        type: 'image',
      };
      const result = utils.validateMessageItem(message);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('file path or base64 data');
    });

    it('should reject message with non-existent file', () => {
      const fs = require('fs');
      fs.existsSync.mockReturnValue(false);
      const message = {
        id: '1',
        type: 'image',
        filePath: '/path/to/nonexistent.jpg',
      };
      const result = utils.validateMessageItem(message);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('does not exist');
    });
  });

  describe('validateContactIds', () => {
    it('should validate array of contact IDs', () => {
      const contactIds = ['5511999999999@c.us', '5511888888888@c.us'];
      const result = utils.validateContactIds(contactIds);
      expect(result.valid).toBe(true);
    });

    it('should reject empty array', () => {
      const result = utils.validateContactIds([]);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('at least one contact ID');
    });

    it('should reject non-array input', () => {
      const result = utils.validateContactIds('not an array');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('must be an array');
    });

    it('should reject array exceeding max count', () => {
      const contactIds = Array(1001).fill('5511999999999@c.us');
      const result = utils.validateContactIds(contactIds, 1000);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Maximum');
    });

    it('should reject array with invalid contact ID', () => {
      const contactIds = ['5511999999999@c.us', 'invalid'];
      const result = utils.validateContactIds(contactIds);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Invalid contact ID');
    });
  });

  describe('sanitizeString', () => {
    it('should sanitize normal string', () => {
      const result = utils.sanitizeString('Hello, world!');
      expect(result).toBe('Hello, world!');
    });

    it('should remove null bytes', () => {
      const result = utils.sanitizeString('Hello\0World');
      expect(result).toBe('HelloWorld');
    });

    it('should truncate long strings', () => {
      const longString = 'a'.repeat(2000);
      const result = utils.sanitizeString(longString, 1000);
      expect(result.length).toBe(1000);
    });

    it('should return empty string for non-string input', () => {
      expect(utils.sanitizeString(null)).toBe('');
      expect(utils.sanitizeString(123)).toBe('');
      expect(utils.sanitizeString(undefined)).toBe('');
    });
  });

  describe('validateFileSize', () => {
    it('should validate file within size limit', () => {
      const fs = require('fs');
      fs.statSync.mockReturnValue({ size: 5 * 1024 * 1024 }); // 5MB
      const result = utils.validateFileSize('/path/to/file.jpg', 10);
      expect(result.valid).toBe(true);
    });

    it('should reject file exceeding size limit', () => {
      const fs = require('fs');
      fs.statSync.mockReturnValue({ size: 20 * 1024 * 1024 }); // 20MB
      const result = utils.validateFileSize('/path/to/file.jpg', 10);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('exceeds maximum');
    });
  });
});
