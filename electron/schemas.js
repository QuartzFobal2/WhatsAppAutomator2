// Zod schemas for Electron main process (CommonJS)
// These are the same schemas as shared/validations/schemas.ts but in CommonJS format

const { z } = require('zod');

// Message Item Schema
const messageItemSchema = z.object({
  id: z.string(),
  type: z.enum(['text', 'image', 'file', 'audio', 'video']),
  content: z.string(),
  fileName: z.string().optional(),
  filePath: z.string().optional(),
  base64Data: z.string().optional(),
});

// Message Set Schema
const messageSetSchema = z.object({
  name: z.string().min(1, 'Nome do conjunto é obrigatório').max(100, 'Nome muito longo'),
  messages: z.array(messageItemSchema).min(1, 'Adicione pelo menos uma mensagem'),
});

// Validate messages have content
const messageSetWithContentSchema = messageSetSchema.refine(
  (data) => {
    return data.messages.every((msg) => {
      if (msg.type === 'text') {
        return msg.content.trim().length > 0;
      }
      return msg.filePath || msg.base64Data;
    });
  },
  {
    message: 'Todas as mensagens devem ter conteúdo',
  }
);

// Contact Filter Schema
const contactFilterSchema = z.object({
  lastMessageText: z.string().optional(),
  lastMessageSender: z.enum(['any', 'me', 'contact']).optional(),
  lastMessageWithin: z.enum(['1h', '24h', '7d', '30d']).optional(),
  labels: z.array(z.string()).optional(),
});

// Scheduled Message Schema
// Note: scheduledTime validation for "future" is done in the handler
// because refine with transform can be tricky
const scheduledMessageSchema = z.object({
  contactIds: z.array(z.string().min(1)).min(1, 'Selecione pelo menos um contato'),
  messages: z.array(messageItemSchema).min(1, 'Adicione pelo menos uma mensagem'),
  scheduledTime: z.date(),
});

// Array of message items
const messageItemsArraySchema = z.array(messageItemSchema).min(1, 'Adicione pelo menos uma mensagem');

// Array of contact IDs
const contactIdsArraySchema = z.array(z.string().min(1)).min(1, 'Selecione pelo menos um contato');

module.exports = {
  messageItemSchema,
  messageSetSchema,
  messageSetWithContentSchema,
  contactFilterSchema,
  scheduledMessageSchema,
  messageItemsArraySchema,
  contactIdsArraySchema,
};

