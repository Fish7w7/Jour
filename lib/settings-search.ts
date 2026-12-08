export const settingsPages = {
  appearance: { title: "Aparência", icon: "appearance", tint: "blue" },
  calendar: { title: "Calendário", icon: "calendar", tint: "purple" },
  tracking: { title: "Ponto pessoal", icon: "punch", tint: "blue" },
  notifications: { title: "Notificações", icon: "bell", tint: "amber" },
  privacy: { title: "Privacidade e permissões", icon: "shield", tint: "slate" },
  photos: { title: "Gerenciar fotografias", icon: "archive", tint: "purple" },
  backup: { title: "Dados e armazenamento", icon: "archive", tint: "purple" },
  installation: { title: "Instalação e atualizações", icon: "phone", tint: "blue" },
  about: { title: "Sobre o Jour", icon: "info", tint: "slate" },
} as const;

export type SettingsPage = keyof typeof settingsPages;
export const settingsGroups: { title: string; pages: SettingsPage[] }[] = [
  { title: "Preferências", pages: ["appearance", "calendar", "tracking", "notifications"] },
  { title: "Dados e privacidade", pages: ["privacy", "backup"] },
  { title: "Aplicativo", pages: ["installation", "about"] },
];

type Setting = { page: SettingsPage; label: string; section?: string; description: string; terms?: string; trackingEnabled?: true };
export const settingsIndex = {
  "appearance-preview-title": { page: "appearance", label: "Prévia do aplicativo", description: "Hoje, Calendário e Ponto com a aparência selecionada", terms: "exemplo ver simulação" },
  "appearance-theme": { page: "appearance", label: "Tema do aplicativo", description: "Claro, Escuro ou Automático", terms: "modo noturno sistema visual dark light" },
  "appearance-accent": { page: "appearance", label: "Cor de destaque", description: "Original, Lavanda, Sálvia, Coral ou Grafite", terms: "cores azul paleta" },
  "appearance-cards": { page: "appearance", label: "Estilo do cartão", description: "Original, Aurora, Minimalista ou Horizonte", terms: "cartões gradiente" },
  "appearance-density": { page: "appearance", label: "Densidade visual", description: "Espaçamento confortável ou compacto", terms: "compactar espaço tamanho" },
  "calendar-default": { page: "calendar", label: "Visualização padrão", section: "Ao abrir", description: "Abrir em Mês, Semana ou Agenda", terms: "tela inicial modo" },
  "calendar-remember": { page: "calendar", label: "Lembrar última visualização", section: "Ao abrir", description: "Reabrir a última visualização usada" },
  "calendar-week": { page: "calendar", label: "Lembrar último modo semanal", section: "Ao abrir", description: "Preservar Visão geral ou Por dia" },
  "calendar-filters": { page: "calendar", label: "Lembrar filtros ao abrir", section: "Ao abrir", description: "Preservar as categorias selecionadas" },
  "calendar-summary": { page: "calendar", label: "Mostrar resumo mensal", section: "Exibição e navegação", description: "Contagens de atividades do mês", terms: "estatística" },
  "calendar-gestures": { page: "calendar", label: "Deslizar para mudar de período", section: "Exibição e navegação", description: "Gestos para avançar ou voltar no calendário", terms: "arrastar swipe" },
  "calendar-indicator": { page: "calendar", label: "Indicadores dos dias", description: "Pontos, Barras ou Fundos", terms: "marcadores legenda" },
  "calendar-colors": { page: "calendar", label: "Cores das categorias", description: "Hospital, Senac, feriado e pessoal", terms: "cor paleta destaque" },
  "tracking-enabled": { page: "tracking", label: "Ativar Controle de Ponto Pessoal", section: "Acompanhamento", description: "Mostrar Ponto e integrar Hoje e Calendário", terms: "ativação cartão desativar módulo" },
  "tracking-start": { page: "tracking", label: "Início do acompanhamento", section: "Acompanhamento", description: "Data inicial dos indicadores", terms: "contrato contar jornadas", trackingEnabled: true },
  "tracking-shift": { page: "tracking", label: "Entrada e saída previstas", section: "Jornada prevista", description: "Horários padrão da jornada", terms: "expediente trabalho" },
  "tracking-tolerance": { page: "tracking", label: "Tolerância na entrada e na saída", section: "Jornada prevista", description: "Minutos de tolerância dos registros", terms: "atraso antecedência jornada" },
  "tracking-exceptions": { page: "tracking", label: "Exceções por data", section: "Jornada prevista", description: "Previsão e tolerância para uma data específica", terms: "horário especial" },
  "tracking-reminders": { page: "tracking", label: "Lembretes de ponto", description: "Entrada, saída, pendências e conferências", terms: "aviso notificação frequência antecedência" },
  "tracking-location": { page: "tracking", label: "Assistência por localização", description: "Local de trabalho, proximidade, raio e coordenadas", terms: "gps latitude longitude verificar permissões localização" },
  "tracking-receipts": { page: "tracking", label: "Comprovantes e armazenamento", description: "Imagens no backup, escala de cinza e OCR offline", terms: "foto fotos imagem digitalizar recibo leitor" },
  "tracking-retention": { page: "tracking", label: "Armazenamento de novas digitalizações", section: "Comprovantes e armazenamento", description: "Dados e fotografia, somente dados ou perguntar ao salvar", terms: "foto imagem retenção espaço comprovante" },
  "photo-manager": { page: "photos", label: "Gerenciar fotografias", section: "Dados e armazenamento", description: "Selecionar, exportar ou remover fotos preservando os comprovantes", terms: "imagens armazenamento espaço lote período" },
  "tracking-delete": { page: "tracking", label: "Apagar dados de ponto", section: "Operações destrutivas", description: "Registros, fotos, conferências e ajustes locais", terms: "excluir remover" },
  "notification-device": { page: "notifications", label: "Notificações neste dispositivo", description: "Status, permissão, sincronização e envio de teste", terms: "push ativar desativar inscrição erro" },
  "notification-daily": { page: "notifications", label: "Programação diária", description: "Compromissos de hoje e de amanhã", terms: "lembrete aviso horários agenda" },
  "notification-upcoming": { page: "notifications", label: "Próximas atividades", description: "Aviso antes da entrada e resumo semanal", terms: "lembrete notificação domingo hora começo" },
  "notification-departure": { page: "notifications", label: "Hora de sair", description: "Aviso de saída para Hospital e Senac", terms: "lembrete partida horário" },
  "notification-related": { page: "notifications", label: "Lembretes em outros módulos", description: "Ponto pessoal, datas importantes, aniversários e lembretes do calendário", terms: "aniversário feriado compromisso pessoal" },
  "privacy-local": { page: "privacy", label: "Dados neste dispositivo", description: "Armazenamento local e reconhecimento de imagens", terms: "privacidade ocr offline dados pessoais" },
  "privacy-permissions": { page: "privacy", label: "Permissões do navegador", description: "Câmera, localização e notificações", terms: "gps foto acesso bloqueada autorização ios" },
  "privacy-push": { page: "privacy", label: "Dados enviados para notificações", description: "Inscrição e informações necessárias para agendar avisos", terms: "servidor push dados pessoais compartilhados" },
  "backup-export": { page: "backup", label: "Exportar backup", description: "Salvar uma cópia em JSON ou ZIP com fotos", terms: "baixar exportação armazenamento" },
  "backup-restore": { page: "backup", label: "Restaurar backup", description: "Importar JSON ou ZIP para mesclar ou substituir", terms: "restauração recuperar importar cópia" },
  "app-install": { page: "installation", label: "Instalação do Jour", description: "Abrir pela Tela de Início ou pelo navegador", terms: "instalar pwa atalho" },
  "app-offline": { page: "installation", label: "Disponibilidade offline", description: "Estado do cache da agenda e do OCR", terms: "internet conexão baixar sem rede" },
  "app-updates": { page: "installation", label: "Atualizações", description: "Verificar e aplicar uma atualização disponível", terms: "versão instalar atualizar falha" },
  "app-about": { page: "about", label: "Sobre o Jour", description: "Nome e versão do aplicativo", terms: "ícone informações técnicas" },
  "app-changelog": { page: "about", label: "Novidades e histórico de versões", description: "Mudanças registradas em cada atualização", terms: "changelog release notas" },
  "app-schedule": { page: "about", label: "Agenda oficial", description: "Fonte da programação, período e versão dos dados", terms: "programação contrato turma" },
} as const satisfies Record<string, Setting>;

export type SettingId = keyof typeof settingsIndex;
export type SettingLink = SettingId | "dates" | "personal-calendar";
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
const words = (value: string): string[] => normalize(value).match(/[a-z0-9]+/g) ?? [];

const searchable = (Object.entries(settingsIndex) as [SettingId, Setting][]).map(([id, setting]) => {
  const page = settingsPages[setting.page].title;
  const group = settingsGroups.find(group => group.pages.includes(setting.page))?.title ?? "";
  return {
    id, ...setting,
    path: setting.section ? `${page} › ${setting.section}` : page,
    labelWords: words(setting.label),
    terms: words(`${setting.description} ${setting.terms ?? ""}`),
    context: words(`${page} ${group} ${setting.section ?? ""}`),
  };
});

export function searchSettings(query: string, trackingEnabled: boolean) {
  const tokens = [...new Set(words(query))];
  if (!tokens.length) return [];
  return searchable.flatMap(setting => {
    if (setting.trackingEnabled && !trackingEnabled) return [];
    let score = 0;
    for (const token of tokens) {
      if (setting.labelWords.includes(token)) score += 8;
      else if (setting.labelWords.some(word => word.startsWith(token))) score += 5;
      else if (setting.terms.some(word => word.startsWith(token))) score += 3;
      else if (setting.context.some(word => word.startsWith(token))) score += 1;
      else return [];
    }
    return [{ setting, score }];
  }).sort((a, b) => b.score - a.score).map(({ setting }) => setting);
}
