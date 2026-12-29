import { Outlet, useLocation, Navigate, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import {
  Ticket,
  User,
  LogOut,
  LayoutDashboard,
  LifeBuoy,
  ShieldAlert,
  PlayCircle,
  FileBarChart,
  PlusCircle,
  Folder,
  FileText,
  Wrench,
  CheckCircle,
  Archive,
  Briefcase,
  Gavel,
  FileCheck,
  RotateCcw,
  Search,
  MapPin,
  ChevronDown,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from 'sonner'
import logoBranco from '@/assets/logo_branco_transparente_nitido-80a6a.png'
import { NotificationsDropdown } from '@/components/NotificationsDropdown'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/**
 * Saudação do cabeçalho (28/12/2026 — alinhamento visual com o Gestão de CNH).
 * Só apresentação: usa o nome que o app já carrega em `profile`.
 */
function saudacao(): string {
  const hora = new Date().getHours()
  if (hora < 12) return 'Bom dia'
  if (hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** Primeiro nome, como no CNH ("Boa tarde, Beatriz"). */
function primeiroNome(nome: string | null | undefined): string {
  if (!nome) return ''
  return nome.trim().split(/\s+/)[0] || ''
}

/** Rótulo da página atual, exibido abaixo do título no cabeçalho. */
const ROTULOS_PAGINA: Record<string, string> = {
  '/dashboard': 'Painel',
  '/dashboard/chamados-abertos': 'Fila de Atendimento',
  '/dashboard/meus-atendimentos': 'Atendimentos',
  '/dashboard/meus-chamados': 'Meus Chamados',
  '/dashboard/novo-chamado': 'Abrir Chamado',
  '/dashboard/orcamentos-devolvidos': 'Orçamentos Devolvidos',
  '/dashboard/finalizados': 'Finalizados',
  '/dashboard/juridico': 'Jurídico',
  '/dashboard/defiridos': 'Deferidos',
  '/dashboard/terceiros': 'Terceiros',
  '/dashboard/cobranca-terceiros': 'Cobrança de Terceiros',
  '/dashboard/demanda-judicial': 'Demanda Judicial',
  '/dashboard/admin': 'Painel Administrativo',
  '/dashboard/relatorios': 'Relatórios',
  '/dashboard/documentos': 'Documentos',
  '/dashboard/perfil': 'Perfil',
  '/dashboard/secretaria-tecnica': 'Secretaria Técnica',
  '/dashboard/consulta-colaborador': 'Consultar Avarias',
  '/dashboard/vales-aprovacao': 'Vales para aprovação',
  '/dashboard/vales-aprovacao-alex': 'Vales para Aprovação',
  '/dashboard/autorizacao-vales-claudinei': 'Autorização de Vales',
  '/dashboard/autorizar-parcelas': 'Autorizar Parcelas',
  '/vales-aprovados': 'Vales Aprovados',
  '/coc/novo': 'Abrir Chamado',
  '/coc/sinistros': 'Sinistros',
  '/sos/pendentes': 'Chamados Pendentes',
  '/vistoria/novo': 'Nova Vistoria',
  '/vistoria/pendentes': 'Docs Pendentes',
  '/espelhos-danos': 'Espelhos de Danos',
  '/os-manutencao': 'OS Manutenção',
  '/os-manutencao-leste': 'OS Manutenção Leste',
  '/carros-liberados-plantao': 'Carros Liberados',
  '/carros-liberados-leste': 'Carros Liberados Leste',
}

function rotuloPagina(pathname: string): string {
  if (ROTULOS_PAGINA[pathname]) return ROTULOS_PAGINA[pathname]
  if (pathname.startsWith('/dashboard/chamados/')) return 'Detalhe do Chamado'
  return ''
}

function AppSidebar() {
  const { user, profile, signOut } = useAuth()
  const location = useLocation()

  const tipo = profile?.tipo_usuario
  const isPlanejamento = tipo === 'planejamento'
  const isConsulta = tipo === 'consulta'
  const isBasico = tipo === 'basico'
  const isResponsavel = tipo === 'responsavel' || tipo === 'sinistro'
  const isSinistro = tipo === 'sinistro'
  const isAdmin =
    tipo === 'admin' &&
    user?.email !== 'alex.fontes@viasudeste.com' &&
    user?.email !== 'claudinei.mariano@viasudeste.com'
  const isVistoriador = tipo === 'vistoriador'
  const isCoc = tipo === 'coc'
  const isSos = tipo === 'sos'
  const isJuridico = tipo === 'juridico'
  const isSecretariaTecnica = tipo === 'secretaria_tecnica'
  const isDiretoria = profile?.departamento === 'Diretoria'
  const isDp = tipo === 'dp'
  const isAlexFontes = user?.email === 'alex.fontes@viasudeste.com'
  const isDanielBrotas = user?.email === 'daniel.brotas@viasudeste.com'
  const isBiancaZanatta = user?.email === 'bianca.zanatta@viasudeste.com'
  const isClaudinei = user?.email === 'claudinei.mariano@viasudeste.com'
  const isRaquel = user?.email === 'raquel.santos@viasudeste.com'

  return (
    <Sidebar className="border-r-0">
      <SidebarHeader className="py-4 flex items-center justify-center border-b border-white/10 bg-[#0C1B14]">
        <Link
          to="/dashboard"
          className="flex items-center justify-center w-full hover:opacity-90 transition-opacity"
        >
          <img
            src={logoBranco}
            alt="Via Sudeste"
            className="w-[150px] h-auto max-w-full object-contain"
          />
        </Link>
      </SidebarHeader>
      <SidebarContent className="bg-[#0C1B14]">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {isPlanejamento && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/vales-aprovacao-alex'}
                    className="data-[active=true]:bg-primary data-[active=true]:text-white data-[active=true]:font-semibold hover:bg-white/5 hover:text-white text-white/80 transition-colors"
                  >
                    <Link to="/dashboard/vales-aprovacao-alex">
                      <FileCheck />
                      <span>Vales para Aprovação</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isConsulta && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/consulta-colaborador'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  >
                    <Link to="/dashboard/consulta-colaborador">
                      <Search />
                      <span>Consultar Avarias</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isBasico && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/novo-chamado'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/novo-chamado">
                        <PlusCircle />
                        <span>Abrir Chamado</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/meus-chamados'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/meus-chamados">
                        <Ticket />
                        <span>Meus Chamados</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isAlexFontes && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/admin'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/admin">
                        <ShieldAlert />
                        <span>Painel Admin</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/relatorios'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/relatorios">
                        <FileBarChart />
                        <span>Relatórios</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/meus-atendimentos'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/meus-atendimentos">
                        <PlayCircle />
                        <span>Atendimentos</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/vales-aprovacao-alex'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/vales-aprovacao-alex">
                        <FileCheck />
                        <span>Vales para Aprovação</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/autorizar-parcelas'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/autorizar-parcelas">
                        <CheckCircle />
                        <span>Autorizar Parcelas</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isDanielBrotas && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/cobranca-terceiros'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  >
                    <Link to="/dashboard/cobranca-terceiros">
                      <Briefcase />
                      <span>Cobrança de Terceiros</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isBiancaZanatta && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/autorizacao-vales-claudinei'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  >
                    <Link to="/dashboard/autorizacao-vales-claudinei">
                      <FileCheck />
                      <span>Autorização de Vales</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isClaudinei && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard">
                        <LayoutDashboard />
                        <span>Dashboard</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/relatorios'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/relatorios">
                        <FileBarChart />
                        <span>Relatórios</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/autorizacao-vales-claudinei'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/autorizacao-vales-claudinei">
                        <FileCheck />
                        <span>Autorização de Vales</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isRaquel && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/admin'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  >
                    <Link to="/dashboard/admin">
                      <ShieldAlert />
                      <span>Painel Admin</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {(isResponsavel || isJuridico) && !isDanielBrotas && !isBiancaZanatta && (
                <>
                  {isResponsavel && (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === '/dashboard/chamados-abertos'}
                        className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                      >
                        <Link to="/dashboard/chamados-abertos">
                          <LifeBuoy />
                          <span>Fila de Atendimento</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/meus-atendimentos'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/meus-atendimentos">
                        <PlayCircle />
                        <span>Atendimentos</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  {isSinistro && (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === '/dashboard/orcamentos-devolvidos'}
                        className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                      >
                        <Link to="/dashboard/orcamentos-devolvidos">
                          <RotateCcw />
                          <span>Orçamentos Devolvidos</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                  {(isResponsavel || isJuridico) && (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === '/dashboard/finalizados'}
                        className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                      >
                        <Link to="/dashboard/finalizados">
                          <Archive />
                          <span>Finalizados</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                  {isSinistro && (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === '/dashboard/terceiros'}
                        className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                      >
                        <Link to="/dashboard/terceiros">
                          <Briefcase />
                          <span>Terceiros</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                  {isSinistro && (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === '/dashboard/juridico'}
                        className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                      >
                        <Link to="/dashboard/juridico">
                          <Gavel />
                          <span>Jurídico</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                  {isJuridico && (
                    <>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          asChild
                          isActive={location.pathname === '/dashboard/defiridos'}
                          className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                        >
                          <Link to="/dashboard/defiridos">
                            <Gavel />
                            <span>Deferidos</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          asChild
                          isActive={location.pathname === '/dashboard/cobranca-terceiros'}
                          className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                        >
                          <Link to="/dashboard/cobranca-terceiros">
                            <Briefcase />
                            <span>Cobrança de Terceiros</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          asChild
                          isActive={location.pathname === '/dashboard/demanda-judicial'}
                          className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                        >
                          <Link to="/dashboard/demanda-judicial">
                            <Gavel />
                            <span>Demanda Judicial</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </>
                  )}
                  {(isResponsavel || isJuridico) && (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        asChild
                        isActive={location.pathname === '/dashboard/novo-chamado'}
                        className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                      >
                        <Link to="/dashboard/novo-chamado">
                          <PlusCircle />
                          <span>Abrir Chamado</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )}
                </>
              )}

              {isAdmin && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/admin'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/admin">
                        <ShieldAlert />
                        <span>Painel Admin</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/relatorios'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/relatorios">
                        <FileBarChart />
                        <span>Relatórios</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {(isAdmin || isSecretariaTecnica) && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/secretaria-tecnica'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  ></SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isDiretoria && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/vales-aprovacao'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  >
                    <Link to="/dashboard/vales-aprovacao">
                      <CheckCircle />
                      <span>Vales para aprovação</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}

              {isCoc && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/coc/novo'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/coc/novo">
                        <PlusCircle />
                        <span>Abrir Chamado</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/coc/sinistros'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/coc/sinistros">
                        <FileText />
                        <span>Sinistros</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isSos && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/sos/pendentes'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/sos/pendentes">
                        <LifeBuoy />
                        <span>Chamados Pendentes</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/coc/sinistros'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/coc/sinistros">
                        <FileText />
                        <span>Sinistros</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isVistoriador && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/vistoria/novo'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/vistoria/novo">
                        <PlusCircle />
                        <span>Nova Vistoria</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/vistoria/pendentes'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/vistoria/pendentes">
                        <FileText />
                        <span>Docs Pendentes</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/espelhos-danos'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/espelhos-danos">
                        <FileText />
                        <span>Espelhos de Danos</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isAdmin && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/os-manutencao'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    ></SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/os-manutencao-leste'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    ></SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/carros-liberados-plantao'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    ></SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/carros-liberados-leste'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    ></SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {isDp && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/vales-aprovados'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/vales-aprovados">
                        <CheckCircle />
                        <span>Vales Aprovados</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={location.pathname === '/dashboard/meus-atendimentos'}
                      className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                    >
                      <Link to="/dashboard/meus-atendimentos">
                        <PlayCircle />
                        <span>Atendimentos</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}

              {/* Perfil saiu do menu lateral (28/12/2026 — pedido do dono):
                  agora abre pelo ícone da foto no cabeçalho. */}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {(isResponsavel || isJuridico || isAlexFontes) && !isDanielBrotas && !isBiancaZanatta && (
          <SidebarGroup className="mt-auto">
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={location.pathname === '/dashboard/documentos'}
                    className="data-[active=true]:bg-transparent data-[active=true]:text-[#c8e6c9] hover:bg-[#c8e6c9]/10 hover:text-[#c8e6c9] text-white transition-colors"
                  >
                    <Link to="/dashboard/documentos">
                      <Folder />
                      <span>Documentos</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter className="border-t border-white/10 p-4 bg-[#0C1B14]">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 px-2">
            {profile?.foto_url ? (
              <img
                src={profile.foto_url}
                alt={profile.nome_completo || 'Avatar'}
                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0 bg-white"
              />
            ) : (
              <span className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold uppercase shrink-0">
                {(profile?.nome_completo || user?.email)?.[0]}
              </span>
            )}
            <div
              className="text-sm truncate font-medium flex-1 bg-transparent border-[transparent] shadow-[0px_0px_6px_0px_transparent] text-[#ffffff]"
              title={profile?.nome_completo || user?.email || ''}
            >
              {profile?.nome_completo || user?.email}
            </div>
          </div>
          <Button
            variant="ghost"
            className="w-full justify-start text-red-400 hover:text-red-300 hover:bg-white/10 transition-colors"
            onClick={signOut}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sair
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

function useRealtimeNotifications(
  userId: string | undefined,
  profile: any,
  email: string | undefined,
) {
  const navigate = useNavigate()
  const isRestrictedUser =
    email === 'leandro.ferraz@viasudeste.com' || email === 'sonia.mattoso@viasudeste.com'
  const isAlexFontes = email === 'alex.fontes@viasudeste.com'
  const isAdmin = profile?.tipo_usuario === 'admin'

  useEffect(() => {
    if (!userId) return

    const channel = supabase
      .channel('global_notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'respostas_chamado' },
        async (payload) => {
          if (isRestrictedUser || isAlexFontes || isAdmin) return
          if (payload.new.usuario_id !== userId) {
            const { data } = await supabase
              .from('chamados')
              .select('usuario_id, id')
              .eq('id', payload.new.chamado_id)
              .single()

            if (data && data.usuario_id === userId) {
              const shortId = data.id.split('-')[0].toUpperCase()
              toast.info(`Seu chamado #${shortId} foi respondido!`, {
                position: 'bottom-right',
                duration: 5000,
              })
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'documentos' },
        async (payload) => {
          const doc = payload.new
          if (isAlexFontes) return
          if (isRestrictedUser && doc.tipo_documento !== 'Vale') return
          if (isAdmin && doc.chamado_id) return

          let shouldNotify = false

          if (doc.chamado_id) {
            const { data } = await supabase
              .from('chamados')
              .select('responsavel_id')
              .eq('id', doc.chamado_id)
              .single()

            if (data && data.responsavel_id === userId) {
              shouldNotify = true
            }
          } else {
            if (
              profile?.tipo_usuario === 'responsavel' ||
              profile?.tipo_usuario === 'sinistro' ||
              profile?.tipo_usuario === 'admin' ||
              profile?.tipo_usuario === 'juridico' ||
              profile?.tipo_usuario === 'secretaria_tecnica'
            ) {
              shouldNotify = true
            }
          }

          if (shouldNotify) {
            toast('Novo documento recebido', {
              description: `Um novo documento foi anexado: ${doc.tipo_documento} - ${doc.nome_arquivo}`,
              icon: <FileText className="h-5 w-5 text-[#225f3d]" />,
              duration: 5000,
              position: 'bottom-right',
              action: {
                label: 'Ver',
                onClick: () => navigate('/dashboard/documentos'),
              },
              cancel: {
                label: 'Fechar',
                onClick: () => {},
              },
              style: {
                background: '#ffffff',
                borderLeft: '4px solid #225f3d',
                boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
                color: '#0f172a',
              },
            })
          }
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, profile, navigate])
}

export default function Layout() {
  const { user, profile, loading, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const isAuthRoute =
    location.pathname === '/' ||
    location.pathname === '/cadastro' ||
    location.pathname === '/redefinir-senha'

  useRealtimeNotifications(user?.id, profile, user?.email)

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-full" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
    )
  }

  // Redirect unauthenticated users from protected routes
  if (!user && !isAuthRoute) {
    return <Navigate to="/" replace />
  }

  // Redirect authenticated users from auth routes (exceto na tela de redefinição de senha,
  // onde o usuário em recuperação precisa estar temporariamente logado para chamar updateUser)
  if (user && isAuthRoute && location.pathname !== '/redefinir-senha') {
    if (profile?.tipo_usuario === 'planejamento') {
      return <Navigate to="/dashboard/vales-aprovacao-alex" replace />
    }
    if (user?.email === 'alex.fontes@viasudeste.com') {
      return <Navigate to="/dashboard/admin" replace />
    }
    if (user?.email === 'daniel.brotas@viasudeste.com') {
      return <Navigate to="/dashboard/cobranca-terceiros" replace />
    }
    if (user?.email === 'bianca.zanatta@viasudeste.com') {
      return <Navigate to="/dashboard/autorizacao-vales-claudinei" replace />
    }
    if (user?.email === 'claudinei.mariano@viasudeste.com') {
      return <Navigate to="/dashboard" replace />
    }
    if (profile?.tipo_usuario === 'consulta') {
      return <Navigate to="/dashboard/consulta-colaborador" replace />
    }
    if (profile?.tipo_usuario === 'vistoriador') {
      return <Navigate to="/vistoria/novo" replace />
    }
    if (profile?.tipo_usuario === 'coc') {
      return <Navigate to="/coc/novo" replace />
    }
    if (profile?.tipo_usuario === 'sos') {
      return <Navigate to="/sos/pendentes" replace />
    }
    return <Navigate to="/dashboard" replace />
  }

  // Redirect Planejamento users to allowed routes only
  if (user && profile?.tipo_usuario === 'planejamento') {
    const isPlanejamentoRoute =
      location.pathname === '/dashboard/vales-aprovacao-alex' ||
      location.pathname.startsWith('/dashboard/chamados/') ||
      location.pathname === '/dashboard/perfil'
    if (!isPlanejamentoRoute) {
      return <Navigate to="/dashboard/vales-aprovacao-alex" replace />
    }
  }

  // Redirect Consulta users to allowed routes only
  if (user && profile?.tipo_usuario === 'consulta') {
    const isConsultaRoute =
      location.pathname === '/dashboard/consulta-colaborador' ||
      location.pathname === '/dashboard/perfil' ||
      location.pathname.startsWith('/dashboard/chamados/')
    if (!isConsultaRoute) {
      return <Navigate to="/dashboard/consulta-colaborador" replace />
    }
  }

  // Redirect Secretária Técnica from other areas
  if (user && profile?.tipo_usuario === 'secretaria_tecnica') {
    const isSecRoute =
      location.pathname === '/dashboard/secretaria-tecnica' ||
      location.pathname === '/dashboard/perfil'
    if (!isSecRoute) {
      return <Navigate to="/dashboard/secretaria-tecnica" replace />
    }
  }

  // Redirect Vistoriador from other areas
  if (user && profile?.tipo_usuario === 'vistoriador') {
    const isVistoriadorRoute =
      location.pathname.startsWith('/vistoria') ||
      location.pathname === '/espelhos-danos' ||
      location.pathname === '/dashboard/perfil'
    if (!isVistoriadorRoute) {
      return <Navigate to="/vistoria/novo" replace />
    }
  }

  // Redirect COC from other areas
  if (user && profile?.tipo_usuario === 'coc') {
    const isCocRoute =
      location.pathname.startsWith('/coc') || location.pathname === '/dashboard/perfil'
    if (!isCocRoute) {
      return <Navigate to="/coc/novo" replace />
    }
  }

  // Redirect SOS from other areas
  if (user && profile?.tipo_usuario === 'sos') {
    const isSosRoute =
      location.pathname.startsWith('/sos') ||
      location.pathname === '/coc/sinistros' ||
      location.pathname === '/dashboard/perfil'
    if (!isSosRoute) {
      return <Navigate to="/sos/pendentes" replace />
    }
  }

  // Redirect Juridico from Fila de Atendimento
  if (
    user &&
    profile?.tipo_usuario === 'juridico' &&
    location.pathname === '/dashboard/chamados-abertos'
  ) {
    return <Navigate to="/dashboard/meus-atendimentos" replace />
  }

  // Redirect Alex Fontes from Fila de Atendimento to Admin Panel
  if (
    user &&
    user?.email === 'alex.fontes@viasudeste.com' &&
    location.pathname === '/dashboard/chamados-abertos'
  ) {
    return <Navigate to="/dashboard/admin" replace />
  }

  // Prevent unauthorized users from accessing Autorizar Parcelas
  if (
    user &&
    location.pathname === '/dashboard/autorizar-parcelas' &&
    user?.email !== 'alex.fontes@viasudeste.com'
  ) {
    return <Navigate to="/dashboard" replace />
  }

  // Prevent unauthorized users from accessing Vales Aprovacao Alex
  // Allowed: Alex Fontes and users with the planejamento profile
  if (
    user &&
    location.pathname === '/dashboard/vales-aprovacao-alex' &&
    user?.email !== 'alex.fontes@viasudeste.com' &&
    profile?.tipo_usuario !== 'planejamento'
  ) {
    return <Navigate to="/dashboard" replace />
  }

  // Prevent non-admin and non-dp from accessing /vales-aprovados
  if (
    user &&
    location.pathname === '/vales-aprovados' &&
    profile?.tipo_usuario !== 'dp' &&
    profile?.tipo_usuario !== 'admin'
  ) {
    return <Navigate to="/dashboard" replace />
  }

  // Redirect DP from other areas
  if (user && profile?.tipo_usuario === 'dp') {
    const isDpRoute =
      location.pathname === '/vales-aprovados' ||
      location.pathname === '/dashboard/meus-atendimentos' ||
      location.pathname === '/dashboard/perfil'
    if (!isDpRoute) {
      return <Navigate to="/vales-aprovados" replace />
    }
  }

  // Redirect Daniel Brotas to Cobrança de Terceiros only (allow chamado details & profile)
  if (
    user &&
    user?.email === 'daniel.brotas@viasudeste.com' &&
    location.pathname !== '/dashboard/cobranca-terceiros' &&
    location.pathname !== '/dashboard/perfil' &&
    !location.pathname.startsWith('/dashboard/chamados/')
  ) {
    return <Navigate to="/dashboard/cobranca-terceiros" replace />
  }

  // Redirect Bianca Zanatta to Autorização de Vales only (allow chamado details & profile)
  if (
    user &&
    user?.email === 'bianca.zanatta@viasudeste.com' &&
    location.pathname !== '/dashboard/autorizacao-vales-claudinei' &&
    location.pathname !== '/dashboard/perfil' &&
    !location.pathname.startsWith('/dashboard/chamados/')
  ) {
    return <Navigate to="/dashboard/autorizacao-vales-claudinei" replace />
  }

  // Telas operacionais usadas no celular (28/12/2026 — pedido do dono):
  // recebem `main-operacional` para a tabela MANTER a rolagem horizontal.
  // As telas do dashboard seguem com a tabela ajustada à largura da tela.
  const telasOperacionais = [
    '/os-manutencao',
    '/os-manutencao-leste',
    '/carros-liberados-plantao',
    '/carros-liberados-leste',
  ]
  const isTelaOperacional = telasOperacionais.includes(location.pathname)

  // Auth Layout
  if (isAuthRoute) {
    return <Outlet />
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      {/* Rolagem vertical no celular (29/12/2026 — pedido do dono).
          Antes o inset só tinha `min-h-screen`: quando algo trava o body
          (Select, Dialog, tooltip do Radix), o <main> interno ficava com a
          altura do conteúdo e NÃO existia área de rolagem — a tela congelava
          e o fim da lista ficava atrás da barra do navegador.
          Agora o inset tem altura fixa da tela e quem rola é o <main>. */}
      <SidebarInset className="app-inset flex flex-col flex-1 overflow-hidden bg-background">
        <header className="flex h-[68px] shrink-0 items-center border-b px-4 md:px-6 gap-4 bg-white sticky top-0 z-10">
          <SidebarTrigger className="-ml-2 text-foreground" />
          <div className="flex md:hidden items-center ml-2 bg-[#0C1B14] px-2 py-1 rounded">
            <img src={logoBranco} alt="Via Sudeste" className="h-6 w-auto object-contain" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold leading-tight text-foreground md:text-[17px]">
              Via Sudeste - Helpdesk de Avarias
            </h1>
            {rotuloPagina(location.pathname) && (
              <p className="truncate text-xs text-muted-foreground">
                {rotuloPagina(location.pathname)}
              </p>
            )}
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-3 lg:gap-5">
            <div className="hidden text-right lg:block">
              <p className="text-sm font-semibold leading-tight text-foreground">
                {saudacao()}
                {primeiroNome(profile?.nome_completo)
                  ? `, ${primeiroNome(profile?.nome_completo)}`
                  : ''}
              </p>
              {profile?.garagem && (
                <p className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" />
                  Unidade {profile.garagem}
                </p>
              )}
            </div>
            <NotificationsDropdown />
            {/* Avatar com menu (28/12/2026 — pedido do dono): o Perfil saiu do
                sidebar e passa a abrir por aqui, no clique da foto. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Abrir menu do usuário"
                  className="flex items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {profile?.foto_url ? (
                    <img
                      src={profile.foto_url}
                      alt={profile.nome_completo || 'Avatar'}
                      className="w-9 h-9 rounded-full object-cover border border-border"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold uppercase text-sm">
                      {(profile?.nome_completo || user?.email)?.[0]}
                    </span>
                  )}
                  <ChevronDown className="h-4 w-4 text-muted-foreground hidden sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-foreground truncate">
                      {profile?.nome_completo || 'Usuário'}
                    </span>
                    <span className="text-xs text-muted-foreground truncate">{user?.email}</span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer gap-2"
                  onSelect={() => navigate('/dashboard/perfil')}
                >
                  <User className="h-4 w-4" />
                  Meu perfil
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer gap-2 text-red-600 focus:text-red-600"
                  onSelect={() => {
                    signOut()
                    navigate('/', { replace: true })
                  }}
                >
                  <LogOut className="h-4 w-4" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main
          className={
            'main-conteudo flex-1 min-h-0 p-4 sm:p-6 lg:p-8 ' +
            'overflow-y-auto overflow-x-hidden animate-fade-in' +
            (isTelaOperacional ? ' main-operacional' : '')
          }
        >
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
