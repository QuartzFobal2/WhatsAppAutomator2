import { useState, useEffect } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { QRCodeAuth } from "@/components/QRCodeAuth";
import { MessageSetBuilder, type MessageItem } from "@/components/MessageSetBuilder";
import { ContactFilter, type FilterCriteria } from "@/components/ContactFilter";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { ScheduleDialog } from "@/components/ScheduleDialog";
import { MessageQueue, type QueuedMessage } from "@/components/MessageQueue";
import { ContactCard, type Contact } from "@/components/ContactCard";
import { ChatPreview, type Message } from "@/components/ChatPreview";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useWhatsApp } from "@/hooks/useWhatsApp";
import { Plus, Send, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type View = "connection" | "message-sets" | "queue" | "send-campaign";

type SavedMessageSet = {
  id: string;
  name: string;
  messages: MessageItem[];
};

export default function HomeElectron() {
  const { toast } = useToast();
  const {
    isConnected,
    qrCode,
    isLoading,
    dailyMessageCount,
    dailyMessageLimit,
    getContacts,
    getChatHistory,
    sendMessages,
    scheduleMessages,
    filterContacts,
    getAllMessageSets,
    saveMessageSet,
    deleteMessageSet,
    getScheduledMessages,
    cancelScheduled,
    retryScheduled,
  } = useWhatsApp();

  const [currentView, setCurrentView] = useState<View>("connection");
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [showScheduleDialog, setShowScheduleDialog] = useState(false);
  const [showMessageBuilder, setShowMessageBuilder] = useState(false);
  
  const [messageSets, setMessageSets] = useState<SavedMessageSet[]>([]);
  const [selectedMessageSet, setSelectedMessageSet] = useState<SavedMessageSet | null>(null);
  const [currentFilter, setCurrentFilter] = useState<FilterCriteria>({});
  const [filteredContacts, setFilteredContacts] = useState<Contact[]>([]);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [chatHistory, setChatHistory] = useState<Message[]>([]);
  const [queuedMessages, setQueuedMessages] = useState<QueuedMessage[]>([]);
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  const [isLoadingChat, setIsLoadingChat] = useState(false);

  // Load message sets and scheduled messages on mount
  useEffect(() => {
    const loadData = async () => {
      try {
        // Load message sets from database
        const savedSets = await getAllMessageSets();
        if (savedSets.length > 0) {
          setMessageSets(savedSets.map(set => ({
            id: set.id,
            name: set.name,
            messages: set.messages,
          })));
        }

        // Load scheduled messages from database
        const scheduled = await getScheduledMessages();
        if (scheduled.length > 0) {
          const queueItems: QueuedMessage[] = scheduled.flatMap(sched => {
            // We don't have contact names in scheduled messages, so we'll use IDs
            return sched.contactIds.map((contactId: string, idx: number) => ({
              id: `${sched.id}-${idx}`,
              contactName: contactId,
              messageSetName: `Scheduled ${sched.id}`,
              status: sched.status === 'pending' ? 'pending' : sched.status === 'sent' ? 'sent' : 'failed',
              scheduledTime: sched.scheduledTime,
              sentTime: sched.sentTime,
            }));
          });
          setQueuedMessages(queueItems);
        }
      } catch (error) {
        console.error('Error loading data:', error);
        toast({
          title: "Warning",
          description: "Failed to load saved data",
          variant: "destructive",
        });
      }
    };

    if (!isLoading) {
      loadData();
    }
  }, [isLoading, getAllMessageSets, getScheduledMessages, toast]);

  // Listen for scheduled message updates
  useEffect(() => {
    if (!window.whatsapp) return;

    const unsubSent = window.whatsapp.onScheduledSent((scheduledId, stats) => {
      toast({
        title: "Scheduled messages sent",
        description: `${stats.successful} sent successfully${stats.failed > 0 ? `, ${stats.failed} failed` : ''}`,
      });
      // Reload scheduled messages
      getScheduledMessages().then(scheduled => {
        const queueItems: QueuedMessage[] = scheduled.flatMap(sched => {
          return sched.contactIds.map((contactId: string, idx: number) => ({
            id: `${sched.id}-${idx}`,
            contactName: contactId,
            messageSetName: `Scheduled ${sched.id}`,
            status: sched.status === 'pending' ? 'pending' : sched.status === 'sent' ? 'sent' : 'failed',
            scheduledTime: sched.scheduledTime,
            sentTime: sched.sentTime,
          }));
        });
        setQueuedMessages(queueItems);
      });
    });

    const unsubPartial = window.whatsapp.onScheduledPartial((scheduledId, stats) => {
      toast({
        title: "Scheduled messages partially sent",
        description: `${stats.successful} sent, ${stats.failed} failed`,
        variant: "destructive",
      });
    });

    const unsubFailed = window.whatsapp.onScheduledFailed((scheduledId, stats) => {
      toast({
        title: "Scheduled messages failed",
        description: `All ${stats.failed} messages failed to send`,
        variant: "destructive",
      });
    });

    return () => {
      unsubSent();
      unsubPartial();
      unsubFailed();
    };
  }, [getScheduledMessages, toast]);

  useEffect(() => {
    if (isConnected && currentView === "connection") {
      setCurrentView("message-sets");
    }
  }, [isConnected, currentView]);

  const handleSaveMessageSet = async (name: string, messages: MessageItem[]) => {
    try {
      const id = Date.now().toString();
      const result = await saveMessageSet(id, name, messages);
      
      if (result.success) {
        const newSet: SavedMessageSet = {
          id,
          name,
          messages,
        };
        setMessageSets([...messageSets, newSet]);
        setShowMessageBuilder(false);
        toast({
          title: "Message set saved",
          description: `"${name}" has been saved successfully.`,
        });
      } else {
        throw new Error('Failed to save message set');
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to save message set",
        variant: "destructive",
      });
    }
  };

  const handleFilterChange = async (criteria: FilterCriteria) => {
    setCurrentFilter(criteria);
    setIsLoadingContacts(true);
    try {
      const contacts = await filterContacts(criteria);
      setFilteredContacts(contacts);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to filter contacts",
        variant: "destructive",
      });
    } finally {
      setIsLoadingContacts(false);
    }
  };

  const handleSelectContact = async (contact: Contact) => {
    setSelectedContact(contact);
    setIsLoadingChat(true);
    try {
      const history = await getChatHistory(contact.id);
      setChatHistory(history);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load chat history",
        variant: "destructive",
      });
    } finally {
      setIsLoadingChat(false);
    }
  };

  const handleSendMessages = () => {
    if (!isConnected) {
      toast({
        title: "Not connected",
        description: "Please connect WhatsApp first",
        variant: "destructive",
      });
      return;
    }
    if (!selectedMessageSet) {
      toast({
        title: "No message set selected",
        description: "Please select a message set first",
        variant: "destructive",
      });
      return;
    }
    setShowConfirmDialog(true);
  };

  const handleConfirmSend = async (sendNow: boolean) => {
    if (!selectedMessageSet) return;

    if (sendNow) {
      const contactIds = filteredContacts.map((c) => c.id);
      try {
        const results = await sendMessages(contactIds, selectedMessageSet.messages);
        
        const successCount = results.filter((r) => r.success).length;
        const failCount = results.filter((r) => !r.success).length;

        toast({
          title: "Messages sent",
          description: `${successCount} sent successfully${failCount > 0 ? `, ${failCount} failed` : ''}`,
        });

        const newQueue: QueuedMessage[] = results.map((r, i) => ({
          id: Date.now().toString() + i,
          contactName: filteredContacts.find((c) => c.id === r.contactId)?.name || 'Unknown',
          messageSetName: selectedMessageSet.name,
          status: r.success ? 'sent' : 'failed',
          sentTime: new Date(),
        }));

        setQueuedMessages([...queuedMessages, ...newQueue]);
        setCurrentView("queue");
      } catch (error) {
        toast({
          title: "Error",
          description: "Failed to send messages",
          variant: "destructive",
        });
      }
    } else {
      setShowScheduleDialog(true);
    }
  };

  const handleSchedule = async (date: Date, time: string) => {
    if (!selectedMessageSet) return;

    const contactIds = filteredContacts.map((c) => c.id);
    try {
      const result = await scheduleMessages(contactIds, selectedMessageSet.messages, date);
      
      if (result.success) {
        const newQueue: QueuedMessage[] = filteredContacts.map((contact, i) => ({
          id: Date.now().toString() + i,
          contactName: contact.name,
          messageSetName: selectedMessageSet.name,
          status: 'pending',
          scheduledTime: date,
        }));

        setQueuedMessages([...queuedMessages, ...newQueue]);
        toast({
          title: "Messages scheduled",
          description: `${filteredContacts.length} messages scheduled for ${date.toLocaleString()}`,
        });
        setCurrentView("queue");
      } else {
        toast({
          title: "Error",
          description: "Failed to schedule messages",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to schedule messages",
        variant: "destructive",
      });
    }
  };

  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar
          messageSets={messageSets.map(ms => ({
            id: ms.id,
            name: ms.name,
            messageCount: ms.messages.length,
          }))}
          savedFilters={[]}
          onSelectMessageSet={(id) => {
            const set = messageSets.find(ms => ms.id === id);
            if (set) {
              setSelectedMessageSet(set);
              setCurrentView("send-campaign");
            }
          }}
        />
        <div className="flex flex-col flex-1 overflow-hidden">
          <header className="flex items-center justify-between p-4 border-b gap-4">
            <div className="flex items-center gap-4">
              <SidebarTrigger data-testid="button-sidebar-toggle" />
              <h1 className="text-xl font-semibold">WhatsApp Automation</h1>
            </div>
            <div className="flex items-center gap-2">
              {isConnected && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span>
                    Messages: {dailyMessageCount} / {dailyMessageLimit}
                  </span>
                  <div className="h-4 w-24 bg-secondary rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{
                        width: `${Math.min((dailyMessageCount / dailyMessageLimit) * 100, 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
              {isConnected && currentView === "send-campaign" && (
                <Button
                  onClick={handleSendMessages}
                  disabled={!selectedMessageSet || filteredContacts.length === 0}
                  data-testid="button-send-messages"
                >
                  <Send className="h-4 w-4 mr-2" />
                  Send to {filteredContacts.length} contacts
                </Button>
              )}
              <ThemeToggle />
            </div>
          </header>

          <main className="flex-1 overflow-auto">
            <div className="container max-w-7xl mx-auto p-6">
              {currentView === "connection" && (
                <div className="space-y-6">
                  <QRCodeAuth
                    isConnected={isConnected}
                    qrCode={qrCode || undefined}
                  />
                </div>
              )}

              {currentView === "message-sets" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-2xl font-semibold">Message Sets</h2>
                    <Button
                      onClick={() => setShowMessageBuilder(!showMessageBuilder)}
                      data-testid="button-new-message-set"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      New Message Set
                    </Button>
                  </div>

                  {showMessageBuilder && (
                    <MessageSetBuilder onSave={handleSaveMessageSet} />
                  )}

                  {messageSets.length === 0 && !showMessageBuilder && (
                    <div className="text-center py-12 text-muted-foreground">
                      <p>No message sets yet. Create your first message set to get started.</p>
                    </div>
                  )}

                  {messageSets.length > 0 && !showMessageBuilder && (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                      {messageSets.map((set) => (
                        <div
                          key={set.id}
                          className="border rounded-lg p-4 hover:bg-accent transition-colors"
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <h3 className="font-semibold">{set.name}</h3>
                              <p className="text-sm text-muted-foreground mt-1">
                                {set.messages.length} message{set.messages.length !== 1 ? 's' : ''}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={async () => {
                                if (confirm(`Delete "${set.name}"?`)) {
                                  try {
                                    const result = await deleteMessageSet(set.id);
                                    if (result.success) {
                                      setMessageSets(messageSets.filter(ms => ms.id !== set.id));
                                      if (selectedMessageSet?.id === set.id) {
                                        setSelectedMessageSet(null);
                                      }
                                      toast({
                                        title: "Message set deleted",
                                        description: `"${set.name}" has been deleted.`,
                                      });
                                    } else {
                                      throw new Error('Failed to delete message set');
                                    }
                                  } catch (error) {
                                    toast({
                                      title: "Error",
                                      description: "Failed to delete message set",
                                      variant: "destructive",
                                    });
                                  }
                                }
                              }}
                              className="h-8 w-8"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="h-4 w-4"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {currentView === "send-campaign" && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-2xl font-semibold">
                      Send Campaign: {selectedMessageSet?.name}
                    </h2>
                  </div>

                  <div className="grid md:grid-cols-3 gap-6">
                    <div className="md:col-span-1">
                      <ContactFilter
                        availableLabels={[]}
                        onFilterChange={handleFilterChange}
                      />
                    </div>

                    <div className="md:col-span-1">
                      <div className="space-y-4">
                        <h3 className="text-lg font-medium">
                          Matched Contacts ({filteredContacts.length})
                        </h3>
                        {isLoadingContacts ? (
                          <div className="flex justify-center py-8">
                            <Loader2 className="h-6 w-6 animate-spin" />
                          </div>
                        ) : (
                          <ScrollArea className="h-[600px]">
                            <div className="space-y-2">
                              {filteredContacts.map((contact) => (
                                <ContactCard
                                  key={contact.id}
                                  contact={contact}
                                  isSelected={selectedContact?.id === contact.id}
                                  onClick={() => handleSelectContact(contact)}
                                />
                              ))}
                            </div>
                          </ScrollArea>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-1">
                      {selectedContact ? (
                        isLoadingChat ? (
                          <div className="flex justify-center py-8">
                            <Loader2 className="h-6 w-6 animate-spin" />
                          </div>
                        ) : (
                          <ChatPreview
                            contactName={selectedContact.name}
                            contactAvatar={selectedContact.avatar}
                            messages={chatHistory}
                          />
                        )
                      ) : (
                        <div className="flex items-center justify-center h-full border rounded-md bg-muted/20">
                          <p className="text-muted-foreground">
                            Select a contact to preview chat
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {currentView === "queue" && (
                <div className="space-y-6">
                  <h2 className="text-2xl font-semibold">Message Queue</h2>
                  <MessageQueue
                    messages={queuedMessages}
                    onDelete={(id) => {
                      setQueuedMessages(queuedMessages.filter(m => m.id !== id));
                    }}
                  />
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      <ConfirmationDialog
        open={showConfirmDialog}
        onOpenChange={setShowConfirmDialog}
        contacts={filteredContacts}
        messageSetName={selectedMessageSet?.name || ''}
        onConfirm={handleConfirmSend}
      />

      <ScheduleDialog
        open={showScheduleDialog}
        onOpenChange={setShowScheduleDialog}
        onSchedule={handleSchedule}
      />
    </SidebarProvider>
  );
}
