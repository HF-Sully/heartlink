import {NetlifyDB} from '@netlify/database-dev';
import pg from 'pg';
import fs from 'node:fs/promises';
import {getMigrations} from 'better-auth/db/migration';
import {createAuth} from '../server/auth.mjs';
const local=new NetlifyDB({logger:()=>{}});const connectionString=await local.start();const pool=new pg.Pool({connectionString,max:1});
try{const {auth}=createAuth({pool,secret:'local-migration-only-secret-0000000000000',baseURL:'http://127.0.0.1:4173',secure:false});const migration=await getMigrations(auth.options);const sql=await migration.compileMigrations();await fs.writeFile('netlify/database/migrations/20261202140000_accounts.sql',sql);console.log('Generated authentication schema for deploy migrations');}finally{await pool.end();await local.stop();}
