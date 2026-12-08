import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ChatBotListForm } from "../../components/layout/ChatBotList";
import { ChatBotForm } from "../../components/layout/ChatBotForm";
import { Button } from "../../components/ui/button";
import type {
  ChatBot,
  CreateChatBotRequest,
  UpdateChatBotRequest,
} from "../../types/interfaces";
import { listAllChatBots, editChatBot } from "../../services/api";
import * as Sentry from "../../lib/sentry";

// The admin screen is for the owner only (App checks `is_admin`), so its text is not translated.
export default function AdminChatBot() {
  const navigate = useNavigate();
  const [chatBots, setChatBots] = useState<ChatBot[]>([]);
  const [editingChatBot, setEditingChatBot] = useState<ChatBot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadChatBots = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadFailed(false);
      const data = await listAllChatBots();
      setChatBots(data.records);
    } catch (error) {
      setLoadFailed(true);
      Sentry.captureException(error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChatBots();
  }, [loadChatBots]);

  const handleSubmit = async (
    data: CreateChatBotRequest | UpdateChatBotRequest
  ) => {
    // Only editing is offered, so the data always carries an id.
    if (!("_id" in data)) return;
    try {
      setIsSubmitting(true);
      await editChatBot(data);
      setChatBots((prev) =>
        prev.map((c) => (c._id === data._id ? { ...data } : c))
      );
      toast.success("ChatBot updated successfully");
      setEditingChatBot(null);
    } catch (error) {
      toast.error("Failed to update counselor");
      Sentry.captureException(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderContent = () => {
    if (editingChatBot) {
      return (
        <ChatBotForm
          chatBot={editingChatBot}
          onSubmit={handleSubmit}
          onCancel={() => setEditingChatBot(null)}
          isLoading={isSubmitting}
        />
      );
    }
    if (loadFailed) {
      return (
        <div className="text-center py-12">
          <p className="text-muted-foreground mb-4">Failed to load chatbots.</p>
          <Button onClick={() => void loadChatBots()}>Try again</Button>
        </div>
      );
    }
    return (
      <ChatBotListForm
        chatBots={chatBots}
        onEdit={setEditingChatBot}
        isLoading={isLoading}
      />
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto py-8 px-4">
        <Button variant="ghost" className="mb-4" onClick={() => navigate("/chat")}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to chat
        </Button>
        {renderContent()}
      </div>
    </div>
  );
}
