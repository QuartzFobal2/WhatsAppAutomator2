export interface WhatsAppAPI {
  getStatus: () => Promise<{ isReady: boolean; qrCode: string | null; dailyMessageCount: number; dailyMessageLimit: number }>;
  getContacts: () => Promise<Contact[]>;
  getChatHistory: (contactId: string) => Promise<Message[]>;
  sendMessage: (contactId: string, message: string) => Promise<{ success: boolean }>;
  sendMessages: (contactIds: string[], messages: MessageItem[]) => Promise<{ results: Array<{ contactId: string; success: boolean; error?: string }>; dailyMessageCount: number; dailyMessageLimit: number }>;
  scheduleMessages: (contactIds: string[], messages: MessageItem[], scheduledTime: string) => Promise<{ success: boolean; scheduledId?: string }>;
  getScheduledMessages: () => Promise<any[]>;
  cancelScheduled: (scheduledId: string) => Promise<{ success: boolean; error?: string }>;
  retryScheduled: (scheduledId: string) => Promise<{ success: boolean; error?: string }>;
  clearScheduledHistory: () => Promise<{ success: boolean }>;
  filterContacts: (criteria: FilterCriteria) => Promise<Contact[]>;
  
  // Message Sets API
  getAllMessageSets: () => Promise<Array<{ id: string; name: string; messages: MessageItem[]; createdAt: Date; updatedAt: Date }>>;
  saveMessageSet: (id: string, name: string, messages: MessageItem[]) => Promise<{ success: boolean }>;
  deleteMessageSet: (id: string) => Promise<{ success: boolean }>;
  
  // Settings API
  getSetting: (key: string) => Promise<any>;
  setSetting: (key: string, value: any) => Promise<{ success: boolean }>;
  getAllSettings: () => Promise<Record<string, any>>;
  
  onQRCode: (callback: (qr: string) => void) => () => void;
  onReady: (callback: () => void) => () => void;
  onAuthenticated: (callback: () => void) => () => void;
  onAuthFailure: (callback: (msg: string) => void) => () => void;
  onDisconnected: (callback: (reason: string) => void) => () => void;
  onScheduledSent: (callback: (scheduledId: string, stats: { total: number; successful: number; failed: number }) => void) => () => void;
  onScheduledPartial: (callback: (scheduledId: string, stats: { total: number; successful: number; failed: number; errors: string[] }) => void) => () => void;
  onScheduledFailed: (callback: (scheduledId: string, stats: { total: number; successful: number; failed: number; errors: string[] }) => void) => () => void;
  onDailyMessageCountUpdated: (callback: (data: { count: number; limit: number }) => void) => () => void;
}

declare global {
  interface Window {
    whatsapp?: WhatsAppAPI;
  }
}

export type Contact = {
  id: string;
  name: string;
  phone: string;
  avatar?: string;
  lastMessage: string;
  lastMessageTime: Date;
  labels: string[];
  isFromMe: boolean;
};

export type Message = {
  id: string;
  text: string;
  timestamp: Date;
  isFromMe: boolean;
  mediaType?: 'image' | 'audio' | 'video' | 'document';
};

export type MessageItem = {
  id: string;
  type: 'text' | 'image' | 'file' | 'audio' | 'video';
  content: string;
  fileName?: string;
  filePath?: string;
  base64Data?: string;
};

export type FilterCriteria = {
  lastMessageText?: string;
  lastMessageSender?: 'me' | 'contact' | 'any';
  lastMessageWithin?: string;
  labels?: string[];
};
