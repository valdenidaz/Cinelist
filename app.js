// CHAVES DO SUPABASE CONFIGURADAS AUTOMATICAMENTE:
const SUPABASE_URL = 'https://rsicuiqukxmulhbkvum.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJzaWN1aXF4a3htdWxoYmtidnVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUyMTIyMTcsImV4cCI6MjEwMDc4ODIxN30.vIafrVjkAiwfJLGVKmYETmsGe6q2BqQh1DXwCk5ng3I';

const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const authContainer = document.getElementById('auth-container');
const appContainer = document.getElementById('app-container');
const loginForm = document.getElementById('login-form');
const addForm = document.getElementById('add-movie-form');
const pendingList = document.getElementById('pending-list');
const watchedList = document.getElementById('watched-list');

let currentUserName = localStorage.getItem('cinelist_user_name') || '';

_supabase.auth.getSession().then(({ data: { session } }) => {
  if (session) showApp();
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');

  errorEl.innerText = "Entrando...";

  // Tentar Login
  let { data, error } = await _supabase.auth.signInWithPassword({ email, password });

  // Se a conta não existir, cadastra automaticamente no Supabase
  if (error && (error.message.includes("Invalid login credentials") || error.message.includes("invalid_credentials"))) {
    errorEl.innerText = "Criando conta...";
    const signUpResult = await _supabase.auth.signUp({ email, password });
    if (signUpResult.error) {
      errorEl.innerText = "Erro: " + signUpResult.error.message;
      return;
    }
    data = signUpResult.data;
    error = null;
  }

  if (error) {
    errorEl.innerText = "Erro ao entrar: " + error.message;
  } else {
    showApp();
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await _supabase.auth.signOut();
  localStorage.removeItem('cinelist_user_name');
  location.reload();
});

function editName() {
  const newName = prompt("Como você quer ser chamado(a) no app?", currentUserName || "Yuri");
  if (newName && newName.trim()) {
    currentUserName = newName.trim();
    localStorage.setItem('cinelist_user_name', currentUserName);
    document.getElementById('user-greeting').innerText = `Perfil: ${currentUserName}`;
  }
}

function showApp() {
  authContainer.classList.add('hidden');
  appContainer.classList.remove('hidden');
  
  if (!currentUserName) {
    currentUserName = prompt("Qual é o seu nome (ex: Yuri, Mãe)?", "Anônimo") || "Anônimo";
    localStorage.setItem('cinelist_user_name', currentUserName);
  }

  document.getElementById('user-greeting').innerText = `Perfil: ${currentUserName}`;
  loadMovies();
}

async function loadMovies() {
  const { data: movies, error } = await _supabase.from('movies').select('*').order('created_at', { ascending: false });
  if (error) return console.error(error);

  pendingList.innerHTML = '';
  watchedList.innerHTML = '';

  movies.forEach(movie => {
    const li = document.createElement('li');
    li.className = 'movie-item';
    
    const dateObj = new Date(movie.created_at);
    const dateStr = dateObj.toLocaleDateString('pt-BR');

    li.innerHTML = `
      <div class="movie-info" onclick="toggleWatched('${movie.id}', ${movie.watched})">
        <span class="movie-title">${movie.title}</span>
        <span class="movie-meta">Adicionado por ${movie.added_by || 'Alguém'} em ${dateStr}</span>
      </div>
      <button class="delete-btn" onclick="deleteMovie('${movie.id}')">✕</button>
    `;

    if (movie.watched) {
      watchedList.appendChild(li);
    } else {
      pendingList.appendChild(li);
    }
  });
}

addForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('movie-title');
  if (!input.value.trim()) return;

  await _supabase.from('movies').insert([{ 
    title: input.value.trim(), 
    watched: false,
    added_by: currentUserName
  }]);

  input.value = '';
  loadMovies();
});

async function toggleWatched(id, currentStatus) {
  await _supabase.from('movies').update({ watched: !currentStatus }).eq('id', id);
  loadMovies();
}

async function deleteMovie(id) {
  await _supabase.from('movies').delete().eq('id', id);
  loadMovies();
}
