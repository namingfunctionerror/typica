import { Component } from '@angular/core';
import { TypingPage } from './features/typing/typing-page';

@Component({
  imports: [TypingPage],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {}
