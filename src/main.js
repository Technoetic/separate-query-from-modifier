import { ScenarioService } from './services/scenario-service.js';
import { NavigationController } from './services/update-service.js';
import { LabScreen } from './screens/lab-screen.js';
import { QuizScreen } from './screens/quiz-screen.js';
import { RevealController } from './motion/reveal.js';

const labRoot = document.getElementById('lab-root');
const quizRoot = document.getElementById('quiz-root');
const updateBanner = document.getElementById('update-banner');

const scenarioService = new ScenarioService();
const quizScreen = quizRoot ? new QuizScreen(quizRoot) : null;
const labScreen = labRoot
  ? new LabScreen(labRoot, scenarioService, {
      onDraftChange(isDirty) {
        if (!isDirty && updateBanner) updateBanner.hidden = true;
      }
    })
  : null;

const reveal = new RevealController(window);
const navigation = new NavigationController({
  canReload: () => !(labScreen?.hasDirtyDraft() || quizScreen?.hasDirtyDraft()),
  onDeferredUpdate() {
    if (updateBanner) updateBanner.hidden = false;
  }
});

navigation.start();
reveal.start();
if (quizScreen) quizScreen.mount();
if (labScreen) void labScreen.mount();

window.addEventListener('pagehide', () => {
  navigation.dispose();
  reveal.dispose();
  labScreen?.dispose();
  quizScreen?.dispose();
});
