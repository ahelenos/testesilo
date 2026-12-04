const APP_VERSION = "8.0.0";
(() => {
"use strict";
const $=id=>document.getElementById(id);

const ALINE_DIRECTOR_EMAIL = "aline@vigasengenharia.com.br";
const DIRECTOR_WELCOME_MS = 3000;

function installDirectorWelcome(user){
  const card = $("apresentacaoComercialModuleCard");
  if(!card || card.dataset.directorWelcomeBound === "1") return;

  // Somente o e-mail da sessão Supabase autenticada pode ativar a recepção.
  if(String(user?.email || "").trim().toLowerCase() !== ALINE_DIRECTOR_EMAIL) return;
  card.dataset.directorWelcomeBound = "1";

  card.addEventListener("click", event => {
    // Preserva abrir em nova aba e outros comportamentos naturais do link.
    if(event.defaultPrevented || event.button !== 0 ||
       event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if(card.classList.contains("hidden")) return;

    const welcome = $("vigasDirectorWelcome");
    if(!welcome) return; // fallback: navegação padrão
    event.preventDefault();
    if(!welcome.hidden) return; // evita múltiplos timers e cliques
    welcome.hidden = false;
    document.body.classList.add("vigas-director-entering");

    window.setTimeout(() => {
      window.location.assign(card.href);
    }, DIRECTOR_WELCOME_MS);
  });
}

function translateAuthError(message){
  const m=String(message||"");
  const l=m.toLowerCase();
  if(l.includes("invalid login credentials")) return "E-mail ou senha inválidos.";
  if(l.includes("email not confirmed")) return "O e-mail do usuário ainda não foi confirmado.";
  if(l.includes("auth session missing")) return "A sessão expirou. Faça login novamente.";
  if(l.includes("network")) return "Não foi possível conectar ao servidor.";
  return m;
}

async function boot(){
  try{
    const user=await SiloSupabase.getUser();

    // Login automático desativado: sem credenciais padrão e sem
    // preenchimento automático de usuário de teste.
    if(!user){
      $("loginScreen").classList.remove("hidden");
      $("appScreen").classList.add("hidden");
      return;
    }

    const profile=await SiloSupabase.getProfile(user);
    if(!profile) throw new Error("Perfil do usuário não foi encontrado para a sessão autenticada.");

    // Segunda camada de proteção: uma sessão antiga também não pode abrir
    // a aplicação quando o perfil foi marcado como inativo.
    if(profile.active === false){
      await SiloSupabase.signOut();
      $("loginScreen").classList.remove("hidden");
      $("appScreen").classList.add("hidden");
      $("loginError").textContent="Este usuário está inativo. Procure um administrador.";
      return;
    }

    $("loginScreen").classList.add("hidden");
    $("appScreen").classList.remove("hidden");
    $("userRole").textContent=profile.role==="admin"?"ADMIN":"VISUALIZAÇÃO";
    $("userEmail").textContent=user.email||"";

    // O módulo de Usuários é exclusivo do administrador global.
    // A decisão é feita no banco pela função is_global_admin().
    try{
      const { data: isAdmin, error: adminError } =
        await supabaseClient.rpc("is_global_admin");
      if(!adminError && isAdmin === true){
        $("usersModuleCard")?.classList.remove("hidden");
      }
    }catch(adminCheckError){
      console.warn("Não foi possível verificar o acesso ao módulo Usuários.",adminCheckError);
    }

    // Acesso por módulo: sem permissão, o módulo não aparece na Central.
    const moduleCards = [
      ["silo","siloModuleCard"],
      ["manutencao","maintenanceModuleCard"],
      ["ferramentas","toolsModuleCard"],
      ["presenca","presenceModuleCard"],
      ["corpo_prova","corpoProvaModuleCard"],
      ["fechamentos_mes","fechamentosModuleCard"],
      ["controle_consoles","controleConsolesModuleCard"],
      ["controle_compras","controleComprasModuleCard"],
      ["controle_maquiagem","controleMaquiagemModuleCard"],
      ["apresentacao_comercial","apresentacaoComercialModuleCard"]
    ];
    for(const [module,cardId] of moduleCards){
      try{
        let permission;
        if(module === "corpo_prova" || module === "fechamentos_mes" || module === "controle_consoles" || module === "controle_compras" || module === "controle_maquiagem" || module === "apresentacao_comercial"){
          const {data:isGlobalAdmin,error:adminCheckError}=await supabaseClient.rpc("is_global_admin");
          if(!adminCheckError && isGlobalAdmin===true) permission="admin";
          else {
            const permissions=await SiloSupabase.getModulePermissions(user);
            permission=String(permissions[module]||"none").toLowerCase();
          }
        }else{
          permission = await SiloSupabase.getModulePermission(module,user);
        }
        if(["viewer","admin"].includes(String(permission).toLowerCase())){
          $(cardId)?.classList.remove("hidden");
        }
      }catch(moduleError){
        console.warn(`Não foi possível verificar o acesso ao módulo ${module}.`,moduleError);
      }
    }

    // Aplica a recepção somente após a checagem de acesso aos módulos.
    installDirectorWelcome(user);
  }catch(err){
    console.error("Inicialização da Gestão de Fábrica:",err);
    $("loginScreen").classList.remove("hidden");
    $("appScreen").classList.add("hidden");
    $("loginError").textContent=translateAuthError(err?.message||"Não foi possível iniciar a sessão.");
  }
}

$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();
  $("loginError").textContent="";
  try{
    const result=await SiloSupabase.signIn($("loginEmail").value.trim(),$("loginPassword").value);
    if(result?.error) throw result.error;
    await boot();
  }catch(err){
    $("loginError").textContent=translateAuthError(err?.message||"Falha no login.");
  }
});

$("logoutBtn").addEventListener("click",async()=>{
  try{ await SiloSupabase.signOut(); }
  finally{ location.reload(); }
});

boot().catch(err=>{
  console.error(err);
  $("loginError").textContent=translateAuthError(err?.message||"Erro ao iniciar.");
});
})();
