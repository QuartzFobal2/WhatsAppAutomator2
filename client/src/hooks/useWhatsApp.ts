import { useState, useEffect, useCallback } from 'react';
import type { Contact, Message, MessageItem, FilterCriteria } from '@/types/electron';

export function useWhatsApp() {
  const [isConnected, setIsConnected] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dailyMessageCount, setDailyMessageCount] = useState(0);
  const [dailyMessageLimit, setDailyMessageLimit] = useState(1000);

  useEffect(() => {
    // Check if running in Electron
    if (!window.whatsapp) {
      console.warn('Not running in Electron environment');
      setIsLoading(false);
      return;
    }

    // Get initial status
    window.whatsapp.getStatus().then((status) => {
      setIsConnected(status.isReady);
      setQrCode(status.qrCode);
      setDailyMessageCount(status.dailyMessageCount || 0);
      setDailyMessageLimit(status.dailyMessageLimit || 1000);
      setIsLoading(false);
    });

    // Set up event listeners
    const unsubQR = window.whatsapp.onQRCode((qr) => {
      setQrCode(qr);
      setIsConnected(false);
    });

    const unsubReady = window.whatsapp.onReady(() => {
      setIsConnected(true);
      setQrCode(null);
    });

    const unsubDisconnected = window.whatsapp.onDisconnected((reason) => {
      setIsConnected(false);
      console.warn('WhatsApp disconnected:', reason);
    });

    const unsubAuthFailure = window.whatsapp.onAuthFailure((msg) => {
      setIsConnected(false);
      console.error('WhatsApp authentication failure:', msg);
    });

    const unsubDailyCount = window.whatsapp.onDailyMessageCountUpdated((data) => {
      setDailyMessageCount(data.count);
      setDailyMessageLimit(data.limit);
    });

    return () => {
      unsubQR();
      unsubReady();
      unsubDisconnected();
      unsubAuthFailure();
      unsubDailyCount();
    };
  }, []);

  const getContacts = useCallback(async (): Promise<Contact[]> => {
    if (!window.whatsapp) return [];
    try {
      return await window.whatsapp.getContacts();
    } catch (error) {
      console.error('Error getting contacts:', error);
      return [];
    }
  }, []);

  const getChatHistory = useCallback(async (contactId: string): Promise<Message[]> => {
    if (!window.whatsapp) return [];
    try {
      return await window.whatsapp.getChatHistory(contactId);
    } catch (error) {
      console.error('Error getting chat history:', error);
      return [];
    }
  }, []);

  const sendMessage = useCallback(async (contactId: string, message: string): Promise<boolean> => {
    if (!window.whatsapp) return false;
    try {
      const result = await window.whatsapp.sendMessage(contactId, message);
      return result.success;
    } catch (error) {
      console.error('Error sending message:', error);
      return false;
    }
  }, []);

  const sendMessages = useCallback(async (contactIds: string[], messages: MessageItem[]) => {
    if (!window.whatsapp) return [];
    try {
      const response = await window.whatsapp.sendMessages(contactIds, messages);
      // Update daily count from response
      if (response && typeof response === 'object' && 'dailyMessageCount' in response) {
        setDailyMessageCount(response.dailyMessageCount);
        if ('dailyMessageLimit' in response) {
          setDailyMessageLimit(response.dailyMessageLimit);
        }
        return response.results || [];
      }
      // Fallback for old format
      return Array.isArray(response) ? response : [];
    } catch (error) {
      console.error('Error sending messages:', error);
      return [];
    }
  }, []);

  const filterContacts = useCallback(async (criteria: FilterCriteria): Promise<Contact[]> => {
    if (!window.whatsapp) return [];
    try {
      return await window.whatsapp.filterContacts(criteria);
    } catch (error) {
      console.error('Error filtering contacts:', error);
      return [];
    }
  }, []);

  const scheduleMessages = useCallback(async (contactIds: string[], messages: MessageItem[], scheduledTime: Date) => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.scheduleMessages(contactIds, messages, scheduledTime.toISOString());
    } catch (error) {
      console.error('Error scheduling messages:', error);
      return { success: false };
    }
  }, []);

  const getScheduledMessages = useCallback(async () => {
    if (!window.whatsapp) return [];
    try {
      return await window.whatsapp.getScheduledMessages();
    } catch (error) {
      console.error('Error getting scheduled messages:', error);
      return [];
    }
  }, []);

  const cancelScheduled = useCallback(async (scheduledId: string) => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.cancelScheduled(scheduledId);
    } catch (error) {
      console.error('Error canceling scheduled message:', error);
      return { success: false };
    }
  }, []);

  const retryScheduled = useCallback(async (scheduledId: string) => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.retryScheduled(scheduledId);
    } catch (error) {
      console.error('Error retrying scheduled message:', error);
      return { success: false };
    }
  }, []);

  const clearScheduledHistory = useCallback(async () => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.clearScheduledHistory();
    } catch (error) {
      console.error('Error clearing scheduled history:', error);
      return { success: false };
    }
  }, []);

  const getAllMessageSets = useCallback(async () => {
    if (!window.whatsapp) return [];
    try {
      return await window.whatsapp.getAllMessageSets();
    } catch (error) {
      console.error('Error getting message sets:', error);
      return [];
    }
  }, []);

  const saveMessageSet = useCallback(async (id: string, name: string, messages: MessageItem[]) => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.saveMessageSet(id, name, messages);
    } catch (error) {
      console.error('Error saving message set:', error);
      return { success: false };
    }
  }, []);

  const deleteMessageSet = useCallback(async (id: string) => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.deleteMessageSet(id);
    } catch (error) {
      console.error('Error deleting message set:', error);
      return { success: false };
    }
  }, []);

  const getSetting = useCallback(async (key: string) => {
    if (!window.whatsapp) return null;
    try {
      return await window.whatsapp.getSetting(key);
    } catch (error) {
      console.error('Error getting setting:', error);
      return null;
    }
  }, []);

  const setSetting = useCallback(async (key: string, value: any) => {
    if (!window.whatsapp) return { success: false };
    try {
      return await window.whatsapp.setSetting(key, value);
    } catch (error) {
      console.error('Error setting setting:', error);
      return { success: false };
    }
  }, []);

  return {
    isConnected,
    qrCode,
    isLoading,
    dailyMessageCount,
    dailyMessageLimit,
    getContacts,
    getChatHistory,
    sendMessage,
    sendMessages,
    scheduleMessages,
    getScheduledMessages,
    cancelScheduled,
    retryScheduled,
    clearScheduledHistory,
    filterContacts,
    getAllMessageSets,
    saveMessageSet,
    deleteMessageSet,
    getSetting,
    setSetting,
  };
}
