<?php

namespace App\Controller;

use App\Entity\User;
use App\Repository\ConversationRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Annotation\Route;

class DashboardController extends AbstractController
{
    #[Route('/', name: 'app_dashboard')]
    public function index(ConversationRepository $conversationRepository): Response
    {
        /** @var User $user */
        $user = $this->getUser();

        $conversations = $conversationRepository->findForUserOrderedByRecent($user);

        $questionsCount = 0;
        foreach ($conversations as $conversation) {
            foreach ($conversation->getMessages() as $message) {
                if ($message->getSender() === 'user') {
                    $questionsCount++;
                }
            }
        }

        return $this->render('dashboard/index.html.twig', [
            'conversationsCount' => count($conversations),
            'questionsCount' => $questionsCount,
        ]);
    }
}
