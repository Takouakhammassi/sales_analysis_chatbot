<?php

namespace App\Controller;

use App\Entity\ChatMessage;
use App\Entity\Conversation;
use App\Entity\User;
use App\Repository\ChatMessageRepository;
use App\Repository\ConversationRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;
use Symfony\Contracts\HttpClient\HttpClientInterface;

class ChatbotController extends AbstractController
{
    public function __construct(
        private HttpClientInterface $httpClient,
        private string $chatbotApiUrl,
    ) {
    }

    #[Route('/chatbot', name: 'app_chatbot')]
    #[Route('/chatbot/{id<\d+>}', name: 'app_chatbot_conversation')]
    public function index(ConversationRepository $conversationRepository, ?int $id = null): Response
    {
        /** @var User $user */
        $user = $this->getUser();

        $conversations = $conversationRepository->findForUserOrderedByRecent($user);

        // Si aucun ID demandé, on ouvre la plus récente par défaut (ou aucune si l'utilisateur n'en a pas encore)
        $activeId = $id;
        if ($activeId === null && count($conversations) > 0) {
            $activeId = $conversations[0]->getId();
        }

        // Vérifie que la conversation demandée appartient bien à l'utilisateur connecté
        $activeConversation = null;
        if ($activeId !== null) {
            foreach ($conversations as $c) {
                if ($c->getId() === $activeId) {
                    $activeConversation = $c;
                    break;
                }
            }
            if ($activeConversation === null) {
                throw $this->createNotFoundException();
            }
        }

        return $this->render('chatbot/index.html.twig', [
            'conversations' => $conversations,
            'activeConversation' => $activeConversation,
            'activeConversationId' => $activeId,
        ]);
    }

    #[Route('/chatbot/conversations/new', name: 'chatbot_new_conversation', methods: ['POST'])]
    public function newConversation(EntityManagerInterface $entityManager): JsonResponse
    {
        /** @var User $user */
        $user = $this->getUser();

        $conversation = new Conversation();
        $conversation->setUser($user);

        $entityManager->persist($conversation);
        $entityManager->flush();

        return new JsonResponse([
            'id' => $conversation->getId(),
            'title' => $conversation->getTitle(),
        ]);
    }

    #[Route('/chatbot/conversations', name: 'chatbot_list_conversations', methods: ['GET'])]
    public function listConversations(ConversationRepository $conversationRepository): JsonResponse
    {
        /** @var User $user */
        $user = $this->getUser();

        $conversations = $conversationRepository->findForUserOrderedByRecent($user);

        return new JsonResponse(array_map(fn (Conversation $c) => [
            'id' => $c->getId(),
            'title' => $c->getTitle(),
            'updated_at' => $c->getUpdatedAt()->format('Y-m-d H:i:s'),
        ], $conversations));
    }

    #[Route('/chatbot/conversations/{id}/messages', name: 'chatbot_get_messages', methods: ['GET'])]
    public function getMessages(int $id, ConversationRepository $conversationRepository, ChatMessageRepository $chatMessageRepository): JsonResponse
    {
        $conversation = $this->findOwnedConversation($id, $conversationRepository);

        $messages = $chatMessageRepository->findForConversation($conversation);

        return new JsonResponse(array_map(fn (ChatMessage $m) => [
            'id' => $m->getId(),
            'sender' => $m->getSender(),
            'message' => $m->getMessage(),
            'created_at' => $m->getCreatedAt()->format('Y-m-d H:i:s'),
        ], $messages));
    }

    #[Route('/chatbot/conversations/{id}/messages', name: 'chatbot_send_message', methods: ['POST'])]
    public function sendMessage(int $id, Request $request, ConversationRepository $conversationRepository, EntityManagerInterface $entityManager): JsonResponse
    {
        $conversation = $this->findOwnedConversation($id, $conversationRepository);

        $content = json_decode($request->getContent(), true);
        if (!isset($content['question']) || trim($content['question']) === '') {
            return new JsonResponse(['error' => 'No question provided'], 400);
        }
        $question = trim($content['question']);

        if ($conversation->getTitle() === 'Nouvelle conversation') {
            $conversation->deriveTitleFromMessage($question);
        }

        $userMessage = new ChatMessage();
        $userMessage->setConversation($conversation);
        $userMessage->setSender('user');
        $userMessage->setMessage($question);
        $userMessage->setCreatedAt(new \DateTime());
        $entityManager->persist($userMessage);

        try {
            $response = $this->httpClient->request('POST', $this->chatbotApiUrl, [
                'json' => ['message' => $question],
                'timeout' => 15,
            ]);

            $data = $response->toArray(false);

            if (isset($data['error'])) {
                $conversation->touch();
                $entityManager->flush();
                return new JsonResponse(['error' => $data['error']], 502);
            }

            $chatbotMessage = new ChatMessage();
            $chatbotMessage->setConversation($conversation);
            $chatbotMessage->setSender('chatbot');
            $chatbotMessage->setMessage($data['response']);
            $chatbotMessage->setCreatedAt(new \DateTime());
            $entityManager->persist($chatbotMessage);

            $conversation->touch();
            $entityManager->flush();

            return new JsonResponse([
                'response' => $data['response'],
                'id' => $chatbotMessage->getId(),
                'conversation_title' => $conversation->getTitle(),
            ]);
        } catch (\Throwable $e) {
            $conversation->touch();
            $entityManager->flush(); // le message utilisateur reste enregistré
            return new JsonResponse(['error' => 'Le service chatbot est momentanément indisponible.'], 502);
        }
    }

    #[Route('/chatbot/messages/{id}', name: 'chatbot_delete_message', methods: ['DELETE'])]
    public function deleteMessage(int $id, EntityManagerInterface $entityManager, ChatMessageRepository $chatMessageRepository): JsonResponse
    {
        /** @var User $user */
        $user = $this->getUser();

        $message = $chatMessageRepository->find($id);

        if (!$message || $message->getConversation()->getUser()->getId() !== $user->getId()) {
            return new JsonResponse(['error' => 'Message not found'], 404);
        }

        $entityManager->remove($message);
        $entityManager->flush();

        return new JsonResponse(['success' => 'Message deleted']);
    }

    #[Route('/chatbot/conversations/{id}', name: 'chatbot_delete_conversation', methods: ['DELETE'])]
    public function deleteConversation(int $id, EntityManagerInterface $entityManager, ConversationRepository $conversationRepository): JsonResponse
    {
        $conversation = $this->findOwnedConversation($id, $conversationRepository);

        $entityManager->remove($conversation); 
        $entityManager->flush();

        return new JsonResponse(['success' => 'Conversation deleted']);
    }

    private function findOwnedConversation(int $id, ConversationRepository $conversationRepository): Conversation
    {
        /** @var User $user */
        $user = $this->getUser();

        $conversation = $conversationRepository->find($id);

        if (!$conversation || $conversation->getUser()->getId() !== $user->getId()) {
            throw $this->createNotFoundException('Conversation introuvable.');
        }

        return $conversation;
    }
}
