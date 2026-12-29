import { lazy } from 'solid-js';
import { createRouter, defineRoutes } from '@solidjs/router';

const RecipeList = lazy(() => import('@/routes/RecipeList'));
const ImportRecipe = lazy(() => import('@/routes/ImportRecipe'));
const RecipeDetail = lazy(() => import('@/routes/RecipeDetail'));
const CookingMode = lazy(() => import('@/routes/CookingMode'));
const Settings = lazy(() => import('@/routes/Settings'));
const EditRecipe = lazy(() => import('@/routes/EditRecipe'));
const RecipeShell = lazy(() => import('@/components/RecipeShell'));

export const Router = createRouter({
  base: import.meta.env.BASE_URL,
  routes: defineRoutes([
    { path: '/', component: RecipeList },
    { path: '/import', component: ImportRecipe },
    { path: '/settings', component: Settings },
    {
      path: '/recipe/:id',
      component: RecipeShell,
      children: [
        { path: '/', component: RecipeDetail },
        { path: '/cook', component: CookingMode },
      ],
    },
    { path: '/recipe/:id/edit', component: EditRecipe },
  ]),
});

