# HRMS – Stage 1 (Foundation)

Login, Admin / Location HR roles, location access, user and location management.

## Run it on your computer
1. Create a free project at supabase.com. In the project, press **Connect** and copy the
   **Session pooler** connection string (it starts with postgresql://). Put your database password in it.
2. Copy `.env.example` to `.env.local` and fill in all four values.
   (SESSION_SECRET: any long random text, 32+ characters.)
3. In a terminal inside this folder:
       npm install
       npm run setup      (creates the tables and your Admin login, once)
       npm run dev
4. Open http://localhost:3000 and sign in with ADMIN_EMAIL / ADMIN_PASSWORD.
