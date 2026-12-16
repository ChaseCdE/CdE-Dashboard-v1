// Índice de series: list of every dataset with search and filters (assets/js/series-index.js).
import { mountLayout } from '../layout.js';
import { seriesIndexPage } from '../series-index.js';

mountLayout({ active: 'series' });
seriesIndexPage(document.getElementById('series-index'));
