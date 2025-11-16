const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const log = require('electron-log');
const Store = require('electron-store');
const db = require('./database-wrapper.cjs');
const utils = require('./utils.js');
const { validateOrThrow } = require('./zod-validator.js');
const schemas = require('./schemas.js');

// Configure electron-log
log.transports.file.level = 'info';
log.transports.console.level = 'debug';

// Configure electron-store for settings
const store = new Store({
  defaults: {
    contactsLimit: 100,
    messageDelay: { min: 2000, max: 5000 },
    dailyMessageLimit: 1000,
    puppeteerHeadless: true,
    autoBackup: true,
    backupInterval: 24, // hours
    maxBackups: 10,
    enableLogging: true,
    logLevel: 'info',
  },
});

let mainWindow;
let whatsappClient;
let isClientReady = false;
let qrCodeData = null;
let schedulerInterval = null;

// Load persisted rate limiting counters
let dailyMessageCount = store.get('dailyMessageCount', 0);
let lastResetDate = store.get('lastResetDate', new Date().toDateString());

function createWindow() {
  log.info('Creating main window...');
  
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    title: 'WhatsApp Automation',
    backgroundColor: '#f8fafc',
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5000');
    mainWindow.webContents.openDevTools();
    log.info('Loaded development URL: http://localhost:5000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/public/index.html'));
    log.info('Loaded production HTML');
  }

  mainWindow.on('closed', () => {
    log.info('Main window closed');
    mainWindow = null;
  });
}

function initializeWhatsApp() {
  log.info('Initializing WhatsApp client...');
  
  const puppeteerConfig = store.get('puppeteerHeadless', true);
  
  whatsappClient = new Client({
    authStrategy: new LocalAuth({
      dataPath: path.join(app.getPath('userData'), 'whatsapp-session'),
    }),
    puppeteer: {
      headless: puppeteerConfig,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
      ],
    },
  });

  whatsappClient.on('qr', (qr) => {
    log.info('QR Code received');
    qrcode.generate(qr, { small: true });
    qrCodeData = qr;
    if (mainWindow) {
      mainWindow.webContents.send('whatsapp:qr', qr);
    }
  });

  whatsappClient.on('ready', () => {
    log.info('WhatsApp client is ready!');
    isClientReady = true;
    qrCodeData = null;
    if (mainWindow) {
      mainWindow.webContents.send('whatsapp:ready');
    }
  });

  whatsappClient.on('authenticated', () => {
    log.info('WhatsApp authenticated');
    if (mainWindow) {
      mainWindow.webContents.send('whatsapp:authenticated');
    }
  });

  whatsappClient.on('auth_failure', (msg) => {
    log.error('WhatsApp authentication failure:', msg);
    if (mainWindow) {
      mainWindow.webContents.send('whatsapp:auth_failure', msg);
    }
  });

  whatsappClient.on('disconnected', (reason) => {
    log.warn('WhatsApp disconnected:', reason);
    isClientReady = false;
    if (mainWindow) {
      mainWindow.webContents.send('whatsapp:disconnected', reason);
    }
  });

  whatsappClient.initialize();
}

app.whenReady().then(() => {
  log.info('App is ready');
  
  // Initialize database
  try {
    db.initDatabase(app.getPath('userData'));
    log.info('Database initialized successfully');
  } catch (error) {
    log.error('Failed to initialize database:', error);
  }
  
  // Reset daily limit if needed (BEFORE any operations)
  resetDailyLimitIfNeeded();
  log.info(`Daily message count loaded: ${dailyMessageCount} (last reset: ${lastResetDate})`);
  
  // Setup auto-backup if enabled
  setupAutoBackup();
  
  createWindow();
  initializeWhatsApp();
  startScheduler();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Auto-backup functionality
let backupInterval = null;

function setupAutoBackup() {
  const autoBackup = store.get('autoBackup', true);
  if (!autoBackup) {
    log.info('Auto-backup is disabled');
    return;
  }
  
  const backupIntervalHours = store.get('backupInterval', 24);
  const backupIntervalMs = backupIntervalHours * 60 * 60 * 1000;
  
  // Create initial backup
  try {
    const userDataPath = app.getPath('userData');
    const dbPath = path.join(userDataPath, 'whatsapp-automation.db');
    if (fs.existsSync(dbPath)) {
      const backupDir = path.join(userDataPath, 'backups');
      utils.createDatabaseBackup(dbPath, backupDir);
      log.info('Initial auto-backup created');
    }
  } catch (error) {
    log.warn('Failed to create initial auto-backup:', error);
  }
  
  // Schedule periodic backups
  backupInterval = setInterval(() => {
    try {
      const userDataPath = app.getPath('userData');
      const dbPath = path.join(userDataPath, 'whatsapp-automation.db');
      if (fs.existsSync(dbPath)) {
        const backupDir = path.join(userDataPath, 'backups');
        utils.createDatabaseBackup(dbPath, backupDir);
        
        // Clean up old backups
        const maxBackups = store.get('maxBackups', 10);
        const backups = fs.readdirSync(backupDir)
          .filter(f => f.startsWith('whatsapp-automation-backup-') && f.endsWith('.db'))
          .map(f => ({
            name: f,
            path: path.join(backupDir, f),
            time: fs.statSync(path.join(backupDir, f)).mtime
          }))
          .sort((a, b) => b.time - a.time);
        
        if (backups.length > maxBackups) {
          for (const backup of backups.slice(maxBackups)) {
            try {
              fs.unlinkSync(backup.path);
            } catch (err) {
              log.warn(`Failed to remove old backup: ${backup.name}`, err);
            }
          }
        }
        
        log.info(`Auto-backup created (interval: ${backupIntervalHours}h)`);
      }
    } catch (error) {
      log.error('Failed to create auto-backup:', error);
    }
  }, backupIntervalMs);
  
  log.info(`Auto-backup enabled (interval: ${backupIntervalHours} hours)`);
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (whatsappClient) {
      whatsappClient.destroy();
      log.info('WhatsApp client destroyed');
    }
    if (schedulerInterval) {
      clearInterval(schedulerInterval);
    }
    if (backupInterval) {
      clearInterval(backupInterval);
    }
    app.quit();
  }
});

// Reset daily message count if new day
function resetDailyLimitIfNeeded() {
  const today = new Date().toDateString();
  if (lastResetDate !== today) {
    dailyMessageCount = 0;
    lastResetDate = today;
    
    // Persist the reset values
    store.set('dailyMessageCount', 0);
    store.set('lastResetDate', today);
    
    log.info('Daily message count reset to 0 for new day:', today);
  }
}

// Persist daily message count (called after each message sent)
function persistDailyCount() {
  store.set('dailyMessageCount', dailyMessageCount);
  store.set('lastResetDate', lastResetDate);
}

// Scheduler for sending messages at scheduled times
function startScheduler() {
  log.info('Starting message scheduler...');
  
  schedulerInterval = setInterval(async () => {
    try {
      resetDailyLimitIfNeeded();
      
      const scheduledMessages = db.getAllScheduledMessages();
      const now = new Date();
      const toSend = scheduledMessages.filter(
        msg => msg.scheduledTime <= now && msg.status === 'pending'
      );

      for (const scheduled of toSend) {
        try {
          log.info(`Processing scheduled message ${scheduled.id}`);
          const batchResult = await sendMessageBatch(scheduled.contactIds, scheduled.messages);
          const results = batchResult.results || batchResult; // Handle both formats for compatibility
          
          const successCount = results.filter(r => r.success).length;
          const failCount = results.filter(r => !r.success).length;
          
          if (failCount === 0) {
            scheduled.status = 'sent';
            scheduled.sentTime = new Date();
            
            if (mainWindow) {
              mainWindow.webContents.send('scheduled:sent', scheduled.id, {
                total: results.length,
                successful: successCount,
                failed: failCount,
              });
            }
          } else if (successCount === 0) {
            scheduled.status = 'failed';
            scheduled.error = `All ${failCount} messages failed to send`;
            
            if (mainWindow) {
              mainWindow.webContents.send('scheduled:failed', scheduled.id, {
                total: results.length,
                successful: successCount,
                failed: failCount,
                errors: results.filter(r => !r.success).map(r => r.error),
              });
            }
          } else {
            scheduled.status = 'partial';
            scheduled.error = `${failCount} of ${results.length} messages failed`;
            scheduled.sentTime = new Date();
            
            if (mainWindow) {
              mainWindow.webContents.send('scheduled:partial', scheduled.id, {
                total: results.length,
                successful: successCount,
                failed: failCount,
                errors: results.filter(r => !r.success).map(r => r.error),
              });
            }
          }
          
          scheduled.results = results;
          
          // Save updated status to database
          db.saveScheduledMessage(scheduled);
          log.info(`Scheduled message ${scheduled.id} completed with status: ${scheduled.status}`);
        } catch (error) {
          log.error(`Error processing scheduled message ${scheduled.id}:`, error);
          
          scheduled.status = 'failed';
          scheduled.error = error.message;
          db.saveScheduledMessage(scheduled);
          
          if (mainWindow) {
            mainWindow.webContents.send('scheduled:failed', scheduled.id, {
              total: scheduled.contactIds.length,
              successful: 0,
              failed: scheduled.contactIds.length,
              errors: [error.message],
            });
          }
        }
      }
    } catch (error) {
      log.error('Error in scheduler:', error);
    }
  }, 10000); // Check every 10 seconds
}

async function sendMessageBatch(contactIds, messages) {
  if (!isClientReady) {
    throw new Error('WhatsApp client not ready');
  }

  // Note: Input validation is done by the IPC handler using Zod
  // This function only performs I/O-specific validations (file paths, etc.)

  const dailyLimit = store.get('dailyMessageLimit', 1000);
  
  // Check limit before starting (atomic check)
  resetDailyLimitIfNeeded();
  if (dailyMessageCount >= dailyLimit) {
    throw new Error(`Daily message limit of ${dailyLimit} reached. Please try again tomorrow.`);
  }

  const results = [];
  const delay = store.get('messageDelay', { min: 2000, max: 5000 });
  const userDataPath = app.getPath('userData');

  for (const contactId of contactIds) {
    try {
      // Validate contactId
      if (!utils.validateContactId(contactId)) {
        throw new Error('Invalid contact ID format');
      }

      const chat = await whatsappClient.getChatById(contactId);
      
      for (const message of messages) {
        // Check daily limit before each message
        if (dailyMessageCount >= dailyLimit) {
          log.warn('Daily message limit reached mid-batch');
          throw new Error(`Daily message limit of ${dailyLimit} reached`);
        }

        try {
          if (message.type === 'text') {
            const contentValidation = utils.validateMessageContent(message.content);
            if (!contentValidation.valid) {
              log.warn(`Skipping invalid text message: ${contentValidation.error}`);
              continue;
            }
            const sanitizedContent = utils.sanitizeString(message.content);
            await chat.sendMessage(sanitizedContent);
          } else if (['image', 'video', 'audio', 'file'].includes(message.type)) {
            if (message.filePath) {
              try {
                // Sanitize and validate file path
                // Allow files from anywhere (user-selected), but validate they exist
                const sanitizedPath = utils.sanitizeFilePath(message.filePath, userDataPath);
                
                // Validate file size (max 64MB for media)
                const maxSize = message.type === 'video' ? 64 : 16;
                const sizeValidation = utils.validateFileSize(sanitizedPath, maxSize);
                if (!sizeValidation.valid) {
                  log.warn(`File too large: ${sizeValidation.error}`);
                  continue;
                }
                const media = MessageMedia.fromFilePath(sanitizedPath);
                const caption = message.content ? utils.sanitizeString(message.content, 1024) : '';
                await chat.sendMessage(media, { caption });
              } catch (pathError) {
                log.error(`Error processing file path: ${pathError.message}`);
                continue;
              }
            } else if (message.base64Data) {
              // Validate base64 data
              if (typeof message.base64Data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(message.base64Data)) {
                log.warn('Invalid base64 data format');
                continue;
              }
              const mimeTypes = {
                'image': 'image/jpeg',
                'video': 'video/mp4',
                'audio': 'audio/mpeg',
                'file': 'application/pdf',
              };
              const media = new MessageMedia(
                mimeTypes[message.type] || 'application/octet-stream',
                message.base64Data,
                utils.sanitizeString(message.fileName || `file.${message.type}`, 255)
              );
              const caption = message.content ? utils.sanitizeString(message.content, 1024) : '';
              await chat.sendMessage(media, { caption });
            } else {
              log.warn(`Skipping ${message.type} message - no file path or data provided`);
              continue;
            }
          } else {
            log.warn(`Unknown message type: ${message.type}`);
            continue;
          }
          
          // Atomically increment and check limit
          resetDailyLimitIfNeeded();
          dailyMessageCount++;
          
          // Check limit after increment (prevent race condition)
          if (dailyMessageCount > dailyLimit) {
            dailyMessageCount = dailyLimit; // Cap at limit
            log.warn('Daily message limit reached during batch');
            throw new Error(`Daily message limit of ${dailyLimit} reached`);
          }
          
          persistDailyCount(); // Persist immediately after increment
          
          // Notify frontend of updated count
          if (mainWindow) {
            mainWindow.webContents.send('dailyMessageCount:updated', {
              count: dailyMessageCount,
              limit: dailyLimit,
            });
          }
        } catch (messageError) {
          log.error(`Error sending message to ${contactId}:`, messageError);
          // Continue with next message instead of failing entire contact
          continue;
        }
        
        // Random delay between messages (2-5 seconds by default)
        const randomDelay = Math.floor(Math.random() * (delay.max - delay.min + 1)) + delay.min;
        await new Promise(resolve => setTimeout(resolve, randomDelay));
      }

      results.push({ contactId, success: true });
      
      // Save send log
      db.saveSendLog(
        `${Date.now()}-${contactId}`,
        contactId,
        null,
        'success',
        null
      );
      
      log.info(`Successfully sent to ${contactId}`);
    } catch (error) {
      log.error(`Error sending to ${contactId}:`, error);
      const errorMessage = error?.message || 'Unknown error occurred';
      results.push({ contactId, success: false, error: errorMessage });
      
      // Save error log
      db.saveSendLog(
        `${Date.now()}-${contactId}`,
        contactId,
        null,
        'failed',
        errorMessage
      );
    }
  }

  // Return results with updated daily count
  return {
    results,
    dailyMessageCount,
    dailyMessageLimit: store.get('dailyMessageLimit', 1000),
  };
}

// IPC Handlers
ipcMain.handle('whatsapp:getStatus', async () => {
  try {
    return {
      isReady: isClientReady,
      qrCode: qrCodeData,
      dailyMessageCount,
      dailyMessageLimit: store.get('dailyMessageLimit', 1000),
    };
  } catch (error) {
    log.error('Error getting status:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:getContacts', async () => {
  if (!isClientReady) {
    throw new Error('WhatsApp client not ready');
  }

  try {
    const limit = store.get('contactsLimit', 100);
    const chats = await whatsappClient.getChats();
    const contacts = await Promise.all(
      chats.slice(0, limit).map(async (chat) => {
        try {
          const contact = await chat.getContact();
          const messages = await chat.fetchMessages({ limit: 1 });
          const lastMessage = messages[0];

          return {
            id: contact.id._serialized,
            name: contact.name || contact.pushname || contact.number,
            phone: contact.number,
            avatar: await contact.getProfilePicUrl().catch(() => undefined),
            lastMessage: lastMessage?.body || '',
            lastMessageTime: lastMessage?.timestamp ? new Date(lastMessage.timestamp * 1000) : new Date(),
            labels: [],
            isFromMe: lastMessage?.fromMe || false,
          };
        } catch (error) {
          log.warn(`Error processing contact:`, error);
          return null;
        }
      })
    );

    return contacts.filter(c => c !== null);
  } catch (error) {
    log.error('Error fetching contacts:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:getChatHistory', async (event, contactId) => {
  if (!isClientReady) {
    throw new Error('WhatsApp client not ready');
  }

  if (!contactId || typeof contactId !== 'string') {
    throw new Error('Invalid contact ID');
  }

  try {
    const chat = await whatsappClient.getChatById(contactId);
    const messages = await chat.fetchMessages({ limit: 20 });

    return messages.map((msg) => ({
      id: msg.id._serialized,
      text: msg.body,
      timestamp: new Date(msg.timestamp * 1000),
      isFromMe: msg.fromMe,
      mediaType: msg.hasMedia ? msg.type : undefined,
    }));
  } catch (error) {
    log.error(`Error fetching chat history for ${contactId}:`, error);
    throw error;
  }
});

ipcMain.handle('whatsapp:sendMessage', async (event, contactId, message) => {
  if (!isClientReady) {
    throw new Error('WhatsApp client not ready');
  }

  if (!contactId || typeof contactId !== 'string') {
    throw new Error('Invalid contact ID');
  }

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    throw new Error('Invalid message content');
  }

  try {
    const chat = await whatsappClient.getChatById(contactId);
    await chat.sendMessage(message);
    log.info(`Message sent to ${contactId}`);
    return { success: true };
  } catch (error) {
    log.error(`Error sending message to ${contactId}:`, error);
    throw error;
  }
});

ipcMain.handle('whatsapp:sendMessages', async (event, contactIds, messages) => {
  try {
    // Validate inputs with Zod
    validateOrThrow(schemas.contactIdsArraySchema, contactIds);
    validateOrThrow(schemas.messageItemsArraySchema, messages);
    
    // Additional validation for file paths (requires I/O)
    for (const message of messages) {
      if (message.filePath) {
        const fileValidation = utils.validateMessageItem(message);
        if (!fileValidation.valid) {
          throw new Error(`Invalid message: ${fileValidation.error}`);
        }
      }
    }
    
    log.info(`Sending batch of ${messages.length} messages to ${contactIds.length} contacts`);
    return await sendMessageBatch(contactIds, messages);
  } catch (error) {
    log.error('Error in sendMessages:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:scheduleMessages', async (event, contactIds, messages, scheduledTime) => {
  try {
    // Convert scheduledTime to Date if it's a string
    const scheduleDate = scheduledTime instanceof Date ? scheduledTime : new Date(scheduledTime);
    
    // Validate date is valid
    if (isNaN(scheduleDate.getTime())) {
      throw new Error('Invalid scheduled time');
    }
    
    // Validate date is in the future
    if (scheduleDate <= new Date()) {
      throw new Error('Scheduled time must be in the future');
    }
    
    // Validate with Zod schema (structure and types)
    const scheduledData = validateOrThrow(schemas.scheduledMessageSchema, {
      contactIds,
      messages,
      scheduledTime: scheduleDate,
    });
    
    // Additional validation for file paths (requires I/O)
    for (const message of scheduledData.messages) {
      if (message.filePath) {
        const fileValidation = utils.validateMessageItem(message);
        if (!fileValidation.valid) {
          throw new Error(`Invalid message: ${fileValidation.error}`);
        }
      }
    }

    const scheduled = {
      id: Date.now().toString(),
      contactIds: scheduledData.contactIds,
      messages: scheduledData.messages,
      scheduledTime: scheduledData.scheduledTime,
      status: 'pending',
      createdAt: new Date(),
    };

    db.saveScheduledMessage(scheduled);
    log.info(`Scheduled message ${scheduled.id} for ${scheduledData.scheduledTime.toISOString()}`);
    
    return { success: true, scheduledId: scheduled.id };
  } catch (error) {
    log.error('Error scheduling messages:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:getScheduledMessages', async () => {
  try {
    return db.getAllScheduledMessages();
  } catch (error) {
    log.error('Error getting scheduled messages:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:cancelScheduled', async (event, scheduledId) => {
  try {
    if (!scheduledId) {
      throw new Error('Invalid scheduled message ID');
    }

    const messages = db.getAllScheduledMessages();
    const msg = messages.find(m => m.id === scheduledId);
    
    if (!msg) {
      return { success: false, error: 'Scheduled message not found' };
    }
    
    if (msg.status !== 'pending') {
      return { success: false, error: 'Can only cancel pending messages' };
    }
    
    db.deleteScheduledMessage(scheduledId);
    log.info(`Cancelled scheduled message ${scheduledId}`);
    return { success: true };
  } catch (error) {
    log.error('Error cancelling scheduled message:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:retryScheduled', async (event, scheduledId) => {
  try {
    if (!scheduledId) {
      throw new Error('Invalid scheduled message ID');
    }

    const messages = db.getAllScheduledMessages();
    const scheduled = messages.find(m => m.id === scheduledId);
    
    if (!scheduled) {
      return { success: false, error: 'Scheduled message not found' };
    }
    
    if (scheduled.status === 'pending') {
      return { success: false, error: 'Message is already pending' };
    }
    
    scheduled.status = 'pending';
    scheduled.error = null;
    scheduled.sentTime = null;
    scheduled.results = undefined;
    
    db.saveScheduledMessage(scheduled);
    log.info(`Retrying scheduled message ${scheduledId}`);
    
    return { success: true };
  } catch (error) {
    log.error('Error retrying scheduled message:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:clearScheduledHistory', async () => {
  try {
    db.clearCompletedScheduledMessages();
    log.info('Cleared completed scheduled messages');
    return { success: true };
  } catch (error) {
    log.error('Error clearing scheduled history:', error);
    throw error;
  }
});

ipcMain.handle('whatsapp:filterContacts', async (event, criteria) => {
  if (!isClientReady) {
    throw new Error('WhatsApp client not ready');
  }

  try {
    // Validate filter criteria with Zod
    validateOrThrow(schemas.contactFilterSchema, criteria);
    
    const limit = store.get('contactsLimit', 100);
    const chats = await whatsappClient.getChats();
    const filtered = [];

    for (const chat of chats.slice(0, limit)) {
      try {
        const contact = await chat.getContact();
        const messages = await chat.fetchMessages({ limit: 10 });
        
        let matches = true;

        // Filter by last message text
        if (criteria.lastMessageText && messages.length > 0) {
          const hasMatch = messages.some(msg => 
            msg.body.toLowerCase().includes(criteria.lastMessageText.toLowerCase())
          );
          if (!hasMatch) matches = false;
        }

        // Filter by sender
        if (criteria.lastMessageSender && criteria.lastMessageSender !== 'any' && messages.length > 0) {
          const lastMsg = messages[0];
          if (criteria.lastMessageSender === 'me' && !lastMsg.fromMe) matches = false;
          if (criteria.lastMessageSender === 'contact' && lastMsg.fromMe) matches = false;
        }

        // Filter by time
        if (criteria.lastMessageWithin && messages.length > 0) {
          const lastMsg = messages[0];
          const msgTime = new Date(lastMsg.timestamp * 1000);
          const now = new Date();
          const diff = now - msgTime;

          const timeRanges = {
            '1h': 60 * 60 * 1000,
            '24h': 24 * 60 * 60 * 1000,
            '7d': 7 * 24 * 60 * 60 * 1000,
            '30d': 30 * 24 * 60 * 60 * 1000,
          };

          if (diff > timeRanges[criteria.lastMessageWithin]) {
            matches = false;
          }
        }

        if (matches) {
          const lastMessage = messages[0];
          filtered.push({
            id: contact.id._serialized,
            name: contact.name || contact.pushname || contact.number,
            phone: contact.number,
            avatar: await contact.getProfilePicUrl().catch(() => undefined),
            lastMessage: lastMessage?.body || '',
            lastMessageTime: lastMessage?.timestamp ? new Date(lastMessage.timestamp * 1000) : new Date(),
            labels: [],
            isFromMe: lastMessage?.fromMe || false,
          });
        }
      } catch (error) {
        log.warn('Error processing chat in filter:', error);
      }
    }

    log.info(`Filtered ${filtered.length} contacts from ${chats.length} total`);
    return filtered;
  } catch (error) {
    log.error('Error filtering contacts:', error);
    throw error;
  }
});

// Message Sets IPC Handlers
ipcMain.handle('messageSets:getAll', async () => {
  try {
    return db.getAllMessageSets();
  } catch (error) {
    log.error('Error getting message sets:', error);
    throw error;
  }
});

ipcMain.handle('messageSets:save', async (event, id, name, messages) => {
  try {
    // Validate inputs
    if (!id || typeof id !== 'string') {
      throw new Error('Invalid message set ID');
    }
    
    // Validate with Zod schema (includes content validation)
    const validatedData = validateOrThrow(schemas.messageSetWithContentSchema, {
      name,
      messages,
    });
    
    // Sanitize name
    const sanitizedName = utils.sanitizeString(validatedData.name, 255);
    
    // Additional validation for file paths (requires I/O)
    for (const message of validatedData.messages) {
      if (message.filePath) {
        const fileValidation = utils.validateMessageItem(message);
        if (!fileValidation.valid) {
          throw new Error(`Invalid message: ${fileValidation.error}`);
        }
      }
    }
    
    db.saveMessageSet(id, sanitizedName, validatedData.messages);
    log.info(`Saved message set ${id}: ${sanitizedName}`);
    return { success: true };
  } catch (error) {
    log.error('Error saving message set:', error);
    throw error;
  }
});

ipcMain.handle('messageSets:delete', async (event, id) => {
  try {
    if (!id) {
      throw new Error('Message set ID is required');
    }
    
    db.deleteMessageSet(id);
    log.info(`Deleted message set ${id}`);
    return { success: true };
  } catch (error) {
    log.error('Error deleting message set:', error);
    throw error;
  }
});

// Settings IPC Handlers
ipcMain.handle('settings:get', async (event, key) => {
  try {
    return store.get(key);
  } catch (error) {
    log.error('Error getting setting:', error);
    throw error;
  }
});

ipcMain.handle('settings:set', async (event, key, value) => {
  try {
    store.set(key, value);
    log.info(`Setting updated: ${key}`);
    return { success: true };
  } catch (error) {
    log.error('Error setting setting:', error);
    throw error;
  }
});

ipcMain.handle('settings:getAll', async () => {
  try {
    return store.store;
  } catch (error) {
    log.error('Error getting all settings:', error);
    throw error;
  }
});

// Enterprise Features: Backup, Export, Restore

ipcMain.handle('backup:create', async () => {
  try {
    const userDataPath = app.getPath('userData');
    const dbPath = path.join(userDataPath, 'whatsapp-automation.db');
    const backupDir = path.join(userDataPath, 'backups');
    
    if (!fs.existsSync(dbPath)) {
      throw new Error('Database file not found');
    }
    
    const backupPath = utils.createDatabaseBackup(dbPath, backupDir);
    
    // Clean up old backups if needed
    const maxBackups = store.get('maxBackups', 10);
    const backups = fs.readdirSync(backupDir)
      .filter(f => f.startsWith('whatsapp-automation-backup-') && f.endsWith('.db'))
      .map(f => ({
        name: f,
        path: path.join(backupDir, f),
        time: fs.statSync(path.join(backupDir, f)).mtime
      }))
      .sort((a, b) => b.time - a.time);
    
    // Remove old backups
    if (backups.length > maxBackups) {
      for (const backup of backups.slice(maxBackups)) {
        try {
          fs.unlinkSync(backup.path);
          log.info(`Removed old backup: ${backup.name}`);
        } catch (err) {
          log.warn(`Failed to remove old backup: ${backup.name}`, err);
        }
      }
    }
    
    log.info(`Backup created: ${backupPath}`);
    return { success: true, backupPath };
  } catch (error) {
    log.error('Error creating backup:', error);
    throw error;
  }
});

ipcMain.handle('backup:list', async () => {
  try {
    const userDataPath = app.getPath('userData');
    const backupDir = path.join(userDataPath, 'backups');
    
    if (!fs.existsSync(backupDir)) {
      return [];
    }
    
    const backups = fs.readdirSync(backupDir)
      .filter(f => f.startsWith('whatsapp-automation-backup-') && f.endsWith('.db'))
      .map(f => {
        const filePath = path.join(backupDir, f);
        const stats = fs.statSync(filePath);
        return {
          name: f,
          path: filePath,
          size: stats.size,
          created: stats.birthtime,
          modified: stats.mtime
        };
      })
      .sort((a, b) => b.modified - a.modified);
    
    return backups;
  } catch (error) {
    log.error('Error listing backups:', error);
    throw error;
  }
});

ipcMain.handle('backup:restore', async (event, backupPath) => {
  try {
    if (!backupPath || typeof backupPath !== 'string') {
      throw new Error('Invalid backup path');
    }
    
    // Validate backup file exists
    if (!fs.existsSync(backupPath)) {
      throw new Error('Backup file not found');
    }
    
    const userDataPath = app.getPath('userData');
    const dbPath = path.join(userDataPath, 'whatsapp-automation.db');
    
    // Create a backup of current database before restoring
    const currentBackupDir = path.join(userDataPath, 'backups');
    if (fs.existsSync(dbPath)) {
      try {
        utils.createDatabaseBackup(dbPath, currentBackupDir);
      } catch (err) {
        log.warn('Failed to backup current database before restore:', err);
      }
    }
    
    // Copy backup file to database location
    fs.copyFileSync(backupPath, dbPath);
    
    // Reinitialize database connection
    db.initDatabase(userDataPath);
    
    log.info(`Database restored from: ${backupPath}`);
    return { success: true };
  } catch (error) {
    log.error('Error restoring backup:', error);
    throw error;
  }
});

ipcMain.handle('export:data', async () => {
  try {
    const userDataPath = app.getPath('userData');
    const exportData = {
      version: app.getVersion(),
      exportDate: new Date().toISOString(),
      messageSets: db.getAllMessageSets(),
      scheduledMessages: db.getAllScheduledMessages(),
      settings: store.store,
    };
    
    const exportPath = path.join(userDataPath, `export-${Date.now()}.json`);
    fs.writeFileSync(exportPath, JSON.stringify(exportData, null, 2));
    
    log.info(`Data exported to: ${exportPath}`);
    return { success: true, exportPath };
  } catch (error) {
    log.error('Error exporting data:', error);
    throw error;
  }
});

ipcMain.handle('export:selectPath', async () => {
  try {
    if (!mainWindow) {
      throw new Error('Main window not available');
    }
    
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Data',
      defaultPath: `whatsapp-automation-export-${Date.now()}.json`,
      filters: [
        { name: 'JSON Files', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    
    if (result.canceled) {
      return { success: false, canceled: true };
    }
    
    return { success: true, filePath: result.filePath };
  } catch (error) {
    log.error('Error selecting export path:', error);
    throw error;
  }
});
