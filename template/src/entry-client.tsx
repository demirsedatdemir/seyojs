// Tarayıcı girişi: sunucunun gönderdiği HTML'i devralır
import { hydrate } from 'seyojs/client'
import './site.css'
import app from './app'

void hydrate(app)
