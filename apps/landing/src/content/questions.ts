export interface Question {
  question: string;
  answer: string;
}

export const questions: Question[] = [
  {
    question: 'Qual é a diferença para pedir a um chatbot?',
    answer:
      'Um chatbot também reescreve currículos. No Vitfolio o seu perfil fica guardado, então você não recomeça a cada vaga. Cada mudança mostra de onde veio, números e ferramentas sem fonte são recusados, e o arquivo já sai formatado em Word e PDF.'
  },
  {
    question: 'A IA pode errar?',
    answer:
      'Pode. O app barra números e ferramentas que não estão no seu perfil, mas nenhuma checagem pega tudo. Por isso você vê cada mudança, pode desfazer qualquer uma e deve ler o currículo antes de enviar.'
  },
  {
    question: 'Funciona com vagas da Gupy, do LinkedIn e de outros sites?',
    answer:
      'Sim. Você copia o texto da vaga de onde ela estiver e cola no app. O Vitfolio não abre links, não coleta nada desses sites e não se candidata por você.'
  },
  {
    question: 'O que acontece com os meus dados?',
    answer:
      'O seu perfil e as suas candidaturas ficam na sua conta, e as outras pessoas do app não têm acesso a eles. Para ler a vaga e escrever, o Vitfolio envia o texto da vaga e do perfil a provedores de IA fora do Brasil.'
  },
  {
    question: 'Dá para usar um currículo em inglês?',
    answer:
      'Dá. O currículo continua no idioma em que você o escreveu, porque o app não traduz o texto.'
  },
  {
    question: 'Preciso instalar alguma coisa?',
    answer: 'Não. O Vitfolio abre no navegador, no computador ou no celular.'
  }
];
