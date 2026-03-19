import { useForgeStore } from './src/app/store/forge-store.ts';

const store = useForgeStore.getState();

const id = store.createAssistant('Test Assistant');
console.log('Created assistant:', id);

store.setBuildStep(id, 'knowledge');

const updated = useForgeStore.getState().assistants.find(a => a.id === id);
console.log('Build step is now:', updated?.draft.buildStep);
