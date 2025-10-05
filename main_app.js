// Plugin ko globally register karein taky Chart.js ise istemal kar sakein
if (typeof ChartDataLabels !== 'undefined') {
    Chart.register(ChartDataLabels);
}

let dataConfig = {
    rawData: [],
    cleanData: [],
    filteredData: [],
    headers: [],
    types: {}, // { column: 'number' | 'string' | 'date' }
    stats: {},
    totalMissingFixed: 0,
    duplicatesRemoved: 0,
    outliersHandled: 0,
    charts: {}, // Cache for auto-generated charts
    filterState: {
        column: 'none',
        value: 'all',
        start: null,
        end: null
    }
};
let myChart; // For the custom chart sandbox
let activePage = 'overview';
let isChatInitialized = false; // To track if the welcome message has been sent

// --- Utility Functions ---

function showMessage(title, message) {
    document.getElementById('messageTitle').textContent = title;
    document.getElementById('messageText').textContent = message;
    document.getElementById('messageBox').classList.remove('hidden');
}







function toggleDarkMode() {
    document.body.classList.toggle('dark');
    const isDark = document.body.classList.contains('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');

    // NEW: Toggle visibility of sun and moon icons
    document.getElementById('theme-icon-light').classList.toggle('hidden', isDark);
    document.getElementById('theme-icon-dark').classList.toggle('hidden', !isDark);

    if (dataConfig.cleanData.length > 0) {
        renderAllPages();
    }
}

// Check local storage for theme preference
if (localStorage.getItem('theme') === 'dark') {
    document.body.classList.add('dark');
}
// Initial icon setup on page load
document.getElementById('theme-icon-light').classList.toggle('hidden', document.body.classList.contains('dark'));
document.getElementById('theme-icon-dark').classList.toggle('hidden', !document.body.classList.contains('dark'));


// ... (parseNumericValue, formatNumber, toDateString functions remain the same)













/** Converts a string value to number, handling currency, commas, and percentage. */
function parseNumericValue(value) {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return NaN;
    
    // Remove currency symbols, percent, commas, and whitespace
    const cleaned = value.replace(/[$,€£%\s]/g, '').trim();
    if (cleaned === '' || cleaned.toLowerCase() === 'n/a' || cleaned.toLowerCase() === 'null') return NaN;

    return parseFloat(cleaned);
}

/** Formats numbers for display. */
function formatNumber(num) {
    if (typeof num !== 'number' || isNaN(num)) return 'N/A';
    return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** Converts a date object or string to a standardized YYYY-MM-DD string. */
function toDateString(date) {
    if (date instanceof Date && !isNaN(date)) {
        return date.toISOString().split('T')[0];
    }
    if (typeof date === 'string') {
        const d = new Date(date);
        if (!isNaN(d)) return d.toISOString().split('T')[0];
    }
    return null;
}

// --- Export Functions ---
function downloadChart() {
    let chartId;
    if (activePage === 'custom') {
         chartId = 'myChart';
    } else if (activePage === 'categories') {
         chartId = 'chart-category-bar'; // Default chart to download
    } else {
         showMessage("Export Error", "Please switch to the Custom Chart page to download or use the individual page download options.");
         return;
    }

    const chartInstance = Chart.getChart(chartId);
    if (!chartInstance) {
        showMessage("Export Error", "No chart is currently rendered.");
        return;
    }
    
    // Create a temporary link element to trigger the download
    const a = document.createElement('a');
    a.href = chartInstance.toBase64Image();
    a.download = `${activePage}_${chartId}_report.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

// NEW: Export data to CSV
function exportDataToCSV() {
    if (dataConfig.filteredData.length === 0) {
        showMessage("Export Error", "No data to export. Please process a file first.");
        return;
    }

    const headers = dataConfig.headers;
    const rows = dataConfig.filteredData.map(row => 
        headers.map(header => {
            let value = row[header];
            if (typeof value === 'string' && value.includes(',')) {
                return `"${value}"`;
            }
            return value;
        }).join(',')
    );

    const csvContent = "data:text/csv;charset=utf-8," 
        + headers.join(',') + "\n" 
        + rows.join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "clean_data.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// --- Data Processing & Cleaning ---

/** Detects column types (number, string, date) and performs initial numeric conversion. */
function autoTypeDetectionAndConversion(data) {
    if (data.length === 0) return { cleanedData: [], columnTypes: {} };
    const headers = Object.keys(data[0]);
    const columnTypes = {};
    const sampleSize = Math.min(100, data.length);
    const cleanedData = [];

    headers.forEach(header => {
        let numericCount = 0;
        let dateCount = 0;
        let validCount = 0;
        
        // Guess based on header name for date/string
        if (header.toLowerCase().includes('date') || header.toLowerCase().includes('time')) {
            columnTypes[header] = 'date';
            return;
        }

        for (let i = 0; i < sampleSize; i++) {
            const value = data[i][header];
            if (value !== null && value !== undefined && String(value).trim() !== '') {
                validCount++;
                
                const num = parseNumericValue(value);
                if (!isNaN(num)) {
                    numericCount++;
                } else if (!isNaN(new Date(value))) {
                    dateCount++;
                }
            }
        }
        
        if (validCount > 0) {
            // Strong numeric indicator
            if (numericCount / validCount > 0.8) {
                columnTypes[header] = 'number';
            } 
            // Strong date indicator
            else if (dateCount / validCount > 0.5) {
                columnTypes[header] = 'date';
            }
            // Default to string
            else {
                columnTypes[header] = 'string';
            }
        } else {
            columnTypes[header] = 'string';
        }
    });

    // Data Cleaning and Conversion
    data.forEach(row => {
        const newRow = {};
        headers.forEach(header => {
            const value = row[header];
            if (columnTypes[header] === 'number') {
                newRow[header] = parseNumericValue(value);
            } else if (columnTypes[header] === 'date') {
                 // Attempt to convert to date string (for filtering)
                const dateVal = toDateString(value);
                newRow[header] = dateVal || '';
            } else {
                // Keep strings as-is, trim them
                newRow[header] = (value === null || value === undefined) ? '' : String(value).trim();
            }
        });
        cleanedData.push(newRow);
    });

    return { cleanedData, columnTypes };
}

/** Handles missing values based on user action. */
function handleMissingValues(data, action, stats, types) {
    let missingFixed = 0;

    if (action === 'drop') {
        const initialLength = data.length;
        // Filter out rows where any numeric is NaN or any non-numeric is empty string
        dataConfig.cleanData = data.filter(row => !dataConfig.headers.some(header => (types[header] === 'number' && isNaN(row[header])) || ((types[header] === 'string' || types[header] === 'date') && row[header] === '')));
        missingFixed = initialLength - dataConfig.cleanData.length;
    } else if (action === 'mean' || action === 'median' || action === 'mode') {
        data.forEach(row => {
            dataConfig.headers.forEach(header => {
                const stat = stats[header] || {};
                const type = types[header];
                
                if (type === 'number' && isNaN(row[header])) {
                    const fillValue = action === 'mean' ? stat.mean : stat.median;
                    if (fillValue !== undefined && !isNaN(fillValue)) {
                        row[header] = fillValue;
                        missingFixed++;
                    }
                } else if ((type === 'string' || type === 'date') && action === 'mode' && row[header] === '') {
                    const fillValue = stat.mode;
                    if (fillValue !== undefined && fillValue !== 'N/A') {
                        row[header] = fillValue;
                        missingFixed++;
                    }
                }
            });
        });
        dataConfig.cleanData = data;
    }

    dataConfig.totalMissingFixed = missingFixed;
}

/** Detects and handles outliers using IQR method (Cap or Remove). */
function handleOutliers(action) {
    if (action === 'none') return;
    
    let outliersCount = 0;
    const data = dataConfig.cleanData;
    const numericHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'number');

    // Create a new array for data after removing outliers
    let newData = [];

    data.forEach(row => {
        let isOutlierRow = false;
        let rowOutliersCount = 0;

        numericHeaders.forEach(header => {
            const stats = dataConfig.stats[header];
            const value = row[header];
            
            if (!stats || isNaN(value) || stats.q1 === undefined) return;
            
            const IQR = stats.q3 - stats.q1;
            const lowerBound = stats.q1 - 1.5 * IQR;
            const upperBound = stats.q3 + 1.5 * IQR;

            if (value < lowerBound || value > upperBound) {
                isOutlierRow = true;
                rowOutliersCount++;
                
                if (action === 'cap') {
                    if (value < lowerBound) row[header] = lowerBound;
                    if (value > upperBound) row[header] = upperBound;
                }
            }
        });
        
        outliersCount += rowOutliersCount;

        // Only remove the row if action is 'remove' and it contains an outlier
        if (action === 'remove' && isOutlierRow) {
            // Do nothing (row is skipped)
        } else {
            newData.push(row); // Keep the row (capped or clean)
        }
    });

    dataConfig.cleanData = newData;
    dataConfig.outliersHandled = outliersCount;
}


/** Removes duplicate rows based on stringified content. */
function removeDuplicates(data) {
    const uniqueRows = [];
    const seen = new Set();
    let duplicatesRemoved = 0;

    data.forEach(row => {
        const rowString = JSON.stringify(row);
        if (!seen.has(rowString)) {
            seen.add(rowString);
            uniqueRows.push(row);
        } else {
            duplicatesRemoved++;
        }
    });

    dataConfig.duplicatesRemoved = duplicatesRemoved;
    return uniqueRows;
}

/** Core function to calculate descriptive statistics. */
function calculateDescriptiveStats(data) {
    const stats = {};
    const headers = dataConfig.headers || Object.keys(data[0] || {});

    headers.forEach(header => {
        const type = dataConfig.types[header];
        const columnData = data.map(row => row[header]);
        stats[header] = {
            dataType: type,
            nullCount: 0,
        };

        if (type === 'number') {
            const numericData = columnData.filter(v => typeof v === 'number' && !isNaN(v)).sort((a, b) => a - b);
            stats[header].nullCount = columnData.length - numericData.length;

            if (numericData.length > 0) {
                const n = numericData.length;
                const sum = numericData.reduce((a, b) => a + b, 0);
                const mean = sum / n;
                
                const getQuartile = (arr, q) => {
                    const pos = (n - 1) * q;
                    const base = Math.floor(pos);
                    const rest = pos - base;
                    const val1 = arr[base];
                    const val2 = arr[base + 1] !== undefined ? arr[base + 1] : val1;
                    return val1 + rest * (val2 - val1);
                };

                const median = getQuartile(numericData, 0.5);
                const q1 = getQuartile(numericData, 0.25);
                const q3 = getQuartile(numericData, 0.75);

                const variance = numericData.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
                const std = Math.sqrt(variance);

                stats[header] = {
                    ...stats[header],
                    count: n,
                    mean: parseFloat(mean.toFixed(2)),
                    median: parseFloat(median.toFixed(2)),
                    std: parseFloat(std.toFixed(2)),
                    min: parseFloat(numericData[0].toFixed(2)),
                    max: parseFloat(numericData[n - 1].toFixed(2)),
                    q1: parseFloat(q1.toFixed(2)),
                    q3: parseFloat(q3.toFixed(2)),
                };
            }
        } else { // String/Categorical/Date
            stats[header].nullCount = columnData.filter(v => v === '').length;
            const validData = columnData.filter(v => v !== '');
            const counts = validData.reduce((acc, val) => {
                acc[val] = (acc[val] || 0) + 1;
                return acc;
            }, {});
            const sortedCounts = Object.entries(counts).sort(([, a], [, b]) => b - a);
            stats[header].uniqueCount = sortedCounts.length;
            stats[header].mode = sortedCounts.length > 0 ? sortedCounts[0][0] : 'N/A';
        }
    });

    dataConfig.stats = stats;
    return stats;
}

/** Creates a new column based on a simple formula. */
function createDerivedMetric() {
    const newColName = document.getElementById('newColName').value.trim();
    const formula = document.getElementById('newColFormula').value.trim();
    
    if (!newColName || !formula) {
        showMessage("Input Required", "Please enter both a New Column Name and a Formula (e.g., Sales - Cost).");
        return;
    }
    if (dataConfig.headers.includes(newColName)) {
        showMessage("Error", "Column already exists. Please choose a different name.");
        return;
    }

    // Prepare a safe formula for execution
    let safeFormula = formula;
    
    // Map user-provided header names in the formula to a safe access format: row['Original Header']
    dataConfig.headers.forEach(originalHeader => {
        const regex = new RegExp(`\\b${originalHeader}\\b`, 'g');
        safeFormula = safeFormula.replace(regex, `(row['${originalHeader}'] || 0)`);
    });

    try {
        let successCount = 0;
        dataConfig.cleanData.forEach(row => {
            
            // Function to safely evaluate the formula, ensuring numeric types
            const rowFormula = `(function(row) { 
                try {
                    // Replace accessors with numeric checks for safer arithmetic
                    return ${safeFormula.replace(/row\['(.*?)'\]/g, (match, header) => 
                        `(typeof row['${header}'] === 'number' && !isNaN(row['${header}']) ? row['${header}'] : 0)`)}; 
                } catch(e) { 
                    return NaN; 
                } 
            })(row)`;
            
            const result = eval(rowFormula);
            
            if (!isNaN(result)) {
                 row[newColName] = parseFloat(result.toFixed(2));
                 successCount++;
            } else {
                row[newColName] = NaN;
            }
        });
        
        if (successCount === 0) {
             showMessage("Formula Error", "The formula resulted in NaN for all rows. Check your column names or operations.");
             return;
        }

        // Update configuration
        dataConfig.headers.push(newColName);
        dataConfig.types[newColName] = 'number';
        
        // Recalculate stats and update UI elements
        calculateDescriptiveStats(dataConfig.cleanData);
        updateSummaryTable();
        updateSelectors();
        
        showMessage("Success", `Custom column '${newColName}' created successfully.`);

    } catch (e) {
        showMessage("Formula Syntax Error", `Please check the syntax of your formula. Error: ${e.message}`);
    }
}

/** Applies all current filters (Category, Date Range) to the clean data. */
function applyFilters() {
    const filterCol = document.getElementById('filterColumn').value;
    const filterVal = document.getElementById('filterValue').value;
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    
    let filtered = dataConfig.cleanData;
    
    // 1. Category/String Filter
    if (filterCol && filterCol !== 'none' && filterVal !== 'all') {
        filtered = filtered.filter(row => String(row[filterCol]) === filterVal);
    }
    
    // 2. Date Range Filter
    const dateHeader = dataConfig.headers.find(h => dataConfig.types[h] === 'date');
    if (dateHeader && startDate && endDate) {
        const start = new Date(startDate);
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999); // Include the end date fully
        
        filtered = filtered.filter(row => {
            const rowDate = new Date(row[dateHeader]);
            if (isNaN(rowDate)) return false;
            return rowDate >= start && rowDate <= end;
        });
    }
    
    dataConfig.filteredData = filtered;

    if (dataConfig.filteredData.length === 0 && dataConfig.cleanData.length > 0) {
        showMessage("Filter Result", "Current filters resulted in no data. Please adjust your selections.");
    }
    
    // Rerender all pages with filtered data
    renderAllPages();
}

/** Updates the category filter dropdown values based on the selected column. */
function populateFilterValues() {
    const filterCol = document.getElementById('filterColumn').value;
    const filterValueSelect = document.getElementById('filterValue');
    
    filterValueSelect.innerHTML = '<option value="all">All Values</option>';

    if (filterCol && filterCol !== 'none' && dataConfig.types[filterCol] === 'string') {
        const values = Array.from(new Set(dataConfig.cleanData.map(row => row[filterCol]).filter(v => v !== '')));
        values.sort().forEach(val => {
            const option = document.createElement('option');
            option.value = val;
            option.textContent = val;
            filterValueSelect.appendChild(option);
        });
    }
    
    // Apply filters immediately after populating
    applyFilters();
}


// --- Charting Logic ---

function switchPage(pageId) {
    document.querySelectorAll('.page-content').forEach(page => {
        page.style.display = 'none';
    });
    document.getElementById(`page-${pageId}`).style.display = 'block';

    document.querySelectorAll('.tab-button').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelector(`.tab-button[onclick="switchPage('${pageId}')"]`).classList.add('active');
    
    activePage = pageId;

    // Rerender active page
    if (pageId !== 'custom') {
         renderAllPages(); 
    } else {
         renderChart(); // Render the custom chart sandbox
    }
}

/** Suggests the best chart type based on selected columns' data types. */
function suggestChartType(dimensionKey, metricKey) {
    const dimType = dataConfig.types[dimensionKey];
    const metricType = dataConfig.types[metricKey];

    if (!metricKey || metricKey === 'N/A') {
        if (dimType === 'number') return 'histogram'; 
        if (dimType === 'string') return 'pie'; 
        if (dimType === 'date') return 'line';
    } else {
        if (dimType === 'number' && metricType === 'number') return 'scatter'; 
        if (dimType === 'string' && metricType === 'number') return 'bar'; 
        if (dimType === 'date' && metricType === 'number') return 'line'; 
    }
    return 'bar'; 
}

/** Aggregates data for Bar/Line/Pie charts, supporting Sum, Count, and Mean. */
function aggregateData(dimensionKey, metricKey, calculationType = 'sum', dataSet = dataConfig.filteredData) {
    const aggregation = {};
    const metricLabel = metricKey === 'N/A' ? 'Record Count' : metricKey;
    
    dataSet.forEach(row => {
        const dimensionValue = String(row[dimensionKey]).trim() || 'N/A';
        const metricValue = row[metricKey];

        if (!aggregation[dimensionValue]) {
            aggregation[dimensionValue] = { total: 0, count: 0 };
        }

        if (metricKey === 'N/A' || dataConfig.types[metricKey] === 'number') {
            const val = metricKey === 'N/A' ? 1 : (isNaN(metricValue) ? 0 : metricValue);

            aggregation[dimensionValue].total += val;
            if (metricKey === 'N/A') {
                aggregation[dimensionValue].count += 1; 
            } else if (!isNaN(metricValue)) {
                aggregation[dimensionValue].count += 1; 
            }
        }
    });

    const labels = Object.keys(aggregation);
    const data = labels.map(label => {
        const agg = aggregation[label];
        if (calculationType === 'count') {
            return agg.count;
        } else if (calculationType === 'mean' && agg.count > 0) {
            return parseFloat((agg.total / agg.count).toFixed(2));
        }
        return parseFloat(agg.total.toFixed(2)); 
    });
    
    const displayLabel = `${calculationType.toUpperCase()} of ${metricLabel}`;

    const sorted = labels.map((label, index) => ({ label, value: data[index] }))
        .sort((a, b) => b.value - a.value);

    return {
        labels: sorted.map(item => item.label),
        data: sorted.map(item => item.value),
        metricLabel: displayLabel
    };
}

/** Calculates linear regression (y = mx + b) */
function calculateLinearRegression(dataPoints) {
    const n = dataPoints.length;
    if (n < 2) return { m: 0, b: 0, r2: 0, line: [] };

    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    dataPoints.forEach(p => {
        sumX += p.x;
        sumY += p.y;
        sumXY += p.x * p.y;
        sumXX += p.x * p.x;
    });

    const m = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    const b = (sumY - m * sumX) / n;
    
    const minX = Math.min(...dataPoints.map(p => p.x));
    const maxX = Math.max(...dataPoints.map(p => p.x));
    
    const line = [
        { x: minX, y: m * minX + b },
        { x: maxX, y: m * maxX + b }
    ];
    
    // R-squared calculation (simplified for function only)
    let SST = 0;
    let SSE = 0;
    const meanY = sumY / n;
    dataPoints.forEach(p => {
        const yPred = m * p.x + b;
        SST += (p.y - meanY) ** 2;
        SSE += (p.y - yPred) ** 2;
    });
    const r2 = SST === 0 ? 1 : 1 - (SSE / SST);

    return { m: parseFloat(m.toFixed(4)), b: parseFloat(b.toFixed(4)), r2: parseFloat(r2.toFixed(4)), line };
}

/** Calculates a simple moving average */
function calculateMovingAverage(data, period) {
    const maData = [];
    for (let i = 0; i < data.length; i++) {
        if (i < period - 1) {
            maData.push(NaN); // Not enough data for MA
        } else {
            const slice = data.slice(i - period + 1, i + 1);
            const sum = slice.reduce((a, b) => a + b, 0);
            maData.push(parseFloat((sum / period).toFixed(2)));
        }
    }
    return maData;
}

/** Generates the English analytical summary for the chart. */
function generateChartSummary(chartType, aggregated, dimKey, metricKey, extraData = {}) {
    let summary = `<span class="font-bold text-primary-color dark:text-blue-300">Analysis Summary:</span> `;
    const [labels, data] = [aggregated?.labels || [], aggregated?.data || []];
    const total = data.reduce((a, b) => a + b, 0);
    
    if (chartType === 'bar' || chartType === 'pie') {
        const top3 = labels.slice(0, 3).map((l, i) => {
            const percentage = ((data[i] / total) * 100).toFixed(1);
            return `**${l}** (${formatNumber(data[i])}, ${percentage}%)`;
        }).join(', ');
        
        summary += `This ${chartType} chart shows the distribution of ${aggregated.metricLabel} across the ${dimKey}. The **top 3 contributors** are: ${top3}. The total aggregated value is **${formatNumber(total)}**.`;
    } else if (chartType === 'line' && extraData.hasDate) {
         const ma = extraData.maPeriod;
         const trend = extraData.slope > 0 ? 'an upward' : (extraData.slope < 0 ? 'a downward' : 'a flat');
         summary += `This time series analysis plots ${aggregated.metricLabel} over time (${dimKey}). The raw data shows fluctuations, but the **${ma}-period Moving Average** line indicates **${trend} trend** with an average slope of **${extraData.slope.toFixed(3)}**.`;
    } else if (chartType === 'scatter' && extraData.regression) {
         const { m, r2 } = extraData.regression;
         const correlation = m > 0 ? 'positive' : 'negative';
         const strength = r2 > 0.6 ? 'strong' : (r2 > 0.3 ? 'moderate' : 'weak');
         summary += `This Scatter Plot shows the relationship between **${dimKey}** (X-Axis) and **${metricKey}** (Y-Axis). There is a **${strength} ${correlation} correlation** between the two variables, with an R-squared value of **${r2.toFixed(4)}**.`;
    } else if (chartType === 'histogram') {
         const numericData = dataConfig.stats[dimKey];
         summary += `The Histogram displays the frequency distribution of **${dimKey}**. The data is centered around the mean of **${formatNumber(numericData.mean)}** with a standard deviation of **${formatNumber(numericData.std)}**. Most values fall between ${labels[0]} and ${labels[labels.length - 1]}.`;
    } else if (chartType === 'boxplot') {
         const numericData = dataConfig.stats[dimKey];
         const iqr = numericData.q3 - numericData.q1;
         const lower = numericData.q1 - 1.5 * iqr;
         const upper = numericData.q3 + 1.5 * iqr;
         summary += `The Box Plot shows the distribution and outliers for **${dimKey}**. The median is **${formatNumber(numericData.median)}**. Values outside the range of ${formatNumber(lower.toFixed(2))} to ${formatNumber(upper.toFixed(2))} are considered potential outliers.`;
    } else if (chartType === 'pareto') {
         const contribution = extraData.topContribution;
         const numCategories = extraData.numCategories;
         summary += `The Pareto Chart highlights the 80/20 principle. It shows that the **top ${numCategories} categories** contribute **${contribution.toFixed(1)}% of the total ${aggregated.metricLabel}**. This identifies the key items driving the majority of the business.`;
    } else {
        summary += 'No automated summary available for this chart type or configuration.';
    }
    
    return summary;
}


/** Generates and renders a Chart.js visualization. */
function createChartConfig(chartType, dataSet, dimKey, metricKey, calculationType = 'sum', canvasId = 'myChart') {
    const data = dataSet || dataConfig.filteredData;
    
    // Colors based on theme
    const isDark = document.body.classList.contains('dark');
    const primaryColor = isDark ? '#93c5fd' : '#1e40af';
    const accentColor = isDark ? '#fcd34d' : '#f97316';
    const textColor = isDark ? '#f3f4f6' : '#1f2937';

    let config = {};
    let aggregated;
    let extraData = {};
    
    // Destroy existing chart if it exists
    const existingChart = Chart.getChart(canvasId);
    if (existingChart) existingChart.destroy();
    
    const ctx = document.getElementById(canvasId).getContext('2d');
    
    // --- Logic for Aggregated Charts (Bar/Line/Pie) ---
    if (['bar', 'line', 'pie', 'pareto'].includes(chartType)) {
        aggregated = aggregateData(dimKey, metricKey, calculationType, data);
        
        // Handle empty aggregation result
        if (aggregated.data.length === 0) {
            showMessage("Chart Error", `No data found to plot for Dimension: ${dimKey}.`);
            return null;
        }

        const colors = aggregated.labels.map((_, i) =>
            chartType === 'line' ? primaryColor : (chartType === 'pareto' ? (i < (aggregated.labels.length * 0.2) ? accentColor : primaryColor) : `hsl(${(i * 137.508) % 360}, 70%, 50%)`)
        );
        
        let datasets = [{
            label: aggregated.metricLabel,
            data: aggregated.data,
            backgroundColor: chartType === 'pie' || chartType === 'bar' ? colors : accentColor,
            borderColor: primaryColor,
            borderWidth: 1,
            fill: chartType === 'line',
            tension: 0.4,
            type: chartType === 'pareto' ? 'bar' : chartType
        }];
        
        let options = {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: chartType !== 'pie', labels: { color: textColor } },
                title: { display: true, text: `${aggregated.metricLabel} by ${dimKey}`, color: textColor },
                datalabels: {}
            },
            scales: chartType === 'pie' ? {} : { 
                y: { 
                    beginAtZero: true, 
                    title: { display: true, text: aggregated.metricLabel, color: textColor },
                    ticks: { color: textColor },
                    grid: { color: isDark ? '#444' : '#eee' }
                }, 
                x: { 
                    title: { display: true, text: dimKey, color: textColor },
                    ticks: { color: textColor },
                    grid: { color: isDark ? '#444' : '#eee' }
                } 
            }
        };

        // Pie Chart Specifics (Labels and Percentage)
        if (chartType === 'pie') {
            options.plugins.datalabels = {
                formatter: (value, context) => {
                    const sum = context.dataset.data.reduce((a, b) => a + b, 0);
                    const percentage = (value * 100 / sum).toFixed(1) + "%";
                    const label = context.chart.data.labels[context.dataIndex];
                    return `${label}\n(${percentage})`;
                },
                color: isDark ? '#1f2937' : '#fff',
                font: { weight: 'bold', size: 14 },
                textAlign: 'center',
                align: 'center',
            };
            options.plugins.legend.display = true;
        }
        
        // Line Chart (Time Series) Specifics (Moving Average)
        if (chartType === 'line' && dataConfig.types[dimKey] === 'date') {
            const rawData = datasets[0].data;
            const maData = calculateMovingAverage(rawData, 4); // 4-period moving average
            
            // Simple trend detection
            const slope = (rawData[rawData.length - 1] - rawData[0]) / rawData.length;

            datasets.push({
                label: '4-Period Moving Average',
                data: maData,
                borderColor: accentColor,
                borderWidth: 3,
                pointRadius: 0,
                fill: false,
                tension: 0.4,
                type: 'line'
            });
            
            extraData = { hasDate: true, maPeriod: 4, slope: slope };
        }

        // Pareto Chart Specifics
        if (chartType === 'pareto') {
            let cumulativeData = [];
            let cumulativeTotal = 0;
            aggregated.data.forEach(d => {
                cumulativeTotal += d;
                cumulativeData.push(cumulativeTotal);
            });
            
            const totalValue = cumulativeTotal;
            let topContribution = 0;
            let numCategories = 0;
            
            // Identify 80% contribution
            cumulativeData.forEach((val, index) => {
                const percent = (val / totalValue) * 100;
                if (topContribution < 80) {
                    topContribution = percent;
                    numCategories = index + 1;
                }
            });
            
            datasets.push({
                label: 'Cumulative Percentage',
                data: cumulativeData.map(v => (v / totalValue) * 100),
                borderColor: 'red',
                borderWidth: 2,
                pointRadius: 3,
                fill: false,
                yAxisID: 'cumulative',
                type: 'line'
            });
            
            options.scales.cumulative = {
                type: 'linear',
                position: 'right',
                max: 100,
                title: { display: true, text: 'Cumulative %', color: textColor },
                ticks: { color: textColor }
            };
            options.plugins.legend.display = true;
            extraData = { topContribution, numCategories };
        }


        config = { type: chartType === 'pie' ? 'pie' : 'bar', data: { labels: aggregated.labels, datasets: datasets }, options: options };
    } 
    
    // --- Scatter Plot (Relationship) ---
    else if (chartType === 'scatter') {
        if (dataConfig.types[metricKey] !== 'number' || dataConfig.types[dimKey] !== 'number') {
            showMessage("Chart Type Error", "Scatter plots require two numeric columns.");
            return null;
        }
        
        const dataPoints = data.map(row => ({ x: row[dimKey], y: row[metricKey] })).filter(d => !isNaN(d.x) && !isNaN(d.y));
        const regression = calculateLinearRegression(dataPoints);

        datasets = [{
            label: `${dimKey} vs ${metricKey} Data Points`,
            data: dataPoints,
            backgroundColor: accentColor,
            pointRadius: 5
        },
        {
            label: `Regression Line (R²: ${regression.r2.toFixed(2)})`,
            data: regression.line,
            borderColor: primaryColor,
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            type: 'line' 
        }];
        
        config = {
            type: 'scatter',
            data: { datasets: datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { title: { display: true, text: `Relationship: ${dimKey} vs ${metricKey}`, color: textColor }, legend: { labels: { color: textColor } } },
                scales: { x: { type: 'linear', position: 'bottom', title: { display: true, text: dimKey, color: textColor }, ticks: { color: textColor }, grid: { color: isDark ? '#444' : '#eee' } }, y: { title: { display: true, text: metricKey, color: textColor }, ticks: { color: textColor }, grid: { color: isDark ? '#444' : '#eee' } } }
            }
        };
        extraData = { regression };
    } 
    
    // --- Histogram (Frequency) ---
    else if (chartType === 'histogram') {
        if (dataConfig.types[dimKey] !== 'number') {
            showMessage("Chart Type Error", "Histograms require a single numeric column (Dimension).");
            return null;
        }
        const dataValues = data.map(row => row[dimKey]).filter(v => typeof v === 'number' && !isNaN(v));

        if (dataValues.length === 0) { showMessage("Data Error", "No valid numeric data found for Histogram."); return null; }

        // Simple fixed binning (10 bins)
        const minVal = Math.min(...dataValues);
        const maxVal = Math.max(...dataValues);
        const range = maxVal - minVal;
        const bins = 10;
        const binSize = range / bins;

        const binLabels = [];
        const binCounts = Array(bins).fill(0);

        for(let i=0; i<bins; i++){
            const start = minVal + i * binSize;
            const end = minVal + (i + 1) * binSize;
            binLabels.push(`[${start.toFixed(2)} - ${end.toFixed(2)})`);
        }

        dataValues.forEach(value => {
            let binIndex = Math.floor((value - minVal) / binSize);
            if (binIndex >= bins) binIndex = bins - 1; 
            if (binIndex < 0) binIndex = 0;
            binCounts[binIndex]++;
        });

        config = {
            type: 'bar',
            data: { labels: binLabels, datasets: [{ label: `${dimKey} Frequency`, data: binCounts, backgroundColor: primaryColor, borderColor: 'white', borderWidth: 1, barPercentage: 1.0, categoryPercentage: 1.0, }] },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { title: { display: true, text: `Histogram: ${dimKey} Frequency Distribution`, color: textColor } },
                scales: { y: { beginAtZero: true, title: { display: true, text: 'Frequency', color: textColor }, ticks: { color: textColor }, grid: { color: isDark ? '#444' : '#eee' } }, x: { title: { display: true, text: 'Value Bins', color: textColor }, ticks: { color: textColor }, grid: { color: isDark ? '#444' : '#eee' } } }
            }
        };
    } 
    
    // --- Box Plot (Outliers) ---
    else if (chartType === 'boxplot') {
        if (dataConfig.types[dimKey] !== 'number') {
            showMessage("Chart Type Error", "Box Plots require a single numeric column (Dimension).");
            return null;
        }
        const dataValues = data.map(row => row[dimKey]).filter(v => typeof v === 'number' && !isNaN(v));
        
        if (dataValues.length < 5) {
            showMessage("Data Error", "Box plots require at least 5 valid numeric data points.");
            return null;
        }

        config = {
            type: 'boxplot', 
            data: {
                labels: [dimKey],
                datasets: [{
                    label: dimKey,
                    outlierColor: accentColor,
                    padding: 10,
                    itemRadius: 5,
                    data: [dataValues], 
                    backgroundColor: accentColor,
                    borderColor: primaryColor,
                    borderWidth: 2,
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { title: { display: true, text: `Box Plot: ${dimKey} Outlier Identification`, color: textColor }, legend: { display: false } },
                scales: { y: { beginAtZero: false, title: { display: true, text: dimKey, color: textColor }, ticks: { color: textColor }, grid: { color: isDark ? '#444' : '#eee' } }, x: { ticks: { color: textColor } } }
            }
        };
    }
    
    // Render the chart instance
    const chartInstance = new Chart(ctx, config);

    // Return chart data and instance for summary generation and caching
    return {
        instance: chartInstance,
        aggregated: aggregated,
        extraData: extraData,
        type: chartType
    };
}

/** Renders the chart in the custom sandbox. */
function renderChart() {
    if (dataConfig.filteredData.length === 0) return;

    // Hide other display sections
    document.getElementById('page-custom').style.display = 'block';

    const dimensionKey = document.getElementById('dimensionSelect').value;
    const metricKey = document.getElementById('metricSelect').value;
    const calculationType = document.getElementById('calculationSelect').value;
    let chartType = document.getElementById('chartTypeSelect').value;

    if (!dimensionKey) {
        showMessage("Selection Error", "Please select a Dimension (Group By / X-Axis) column.");
        return;
    }

    if (chartType === 'auto') {
        chartType = suggestChartType(dimensionKey, metricKey);
        document.getElementById('chartTypeSelect').value = chartType; 
    }
    
    // Logic to prevent running bivariate charts without a metric
    if (['bar', 'line', 'pie', 'scatter'].includes(chartType) && metricKey === 'N/A' && calculationType !== 'count') {
        showMessage("Selection Error", "Please select a Metric column for this chart type or change Calculation to 'Count'.");
        return;
    }


    const chartResult = createChartConfig(chartType, dataConfig.filteredData, dimensionKey, metricKey, calculationType, 'myChart');

    // Render summary for custom chart
    if (chartResult) {
        const summary = generateChartSummary(chartResult.type, chartResult.aggregated, dimensionKey, metricKey, chartResult.extraData);
        document.getElementById('summary-custom').innerHTML = summary;
    } else {
         document.getElementById('summary-custom').innerHTML = '<span class="text-red-500">Could not generate chart summary due to missing data or selection error.</span>';
    }
}


/** Renders all auto-generated charts across the 5 report pages. */
function renderAllPages() {
    if (dataConfig.filteredData.length === 0) return;

    const data = dataConfig.filteredData;
    const numericHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'number');
    const stringHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'string');
    const dateHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'date');

    // --- Find Primary Metrics for Auto-Generation ---
    const primaryMetric = numericHeaders.find(h => h.toLowerCase().includes('sales') || h.toLowerCase().includes('revenue') || h.toLowerCase().includes('amount')) || numericHeaders[0];
    const priceMetric = numericHeaders.find(h => h.toLowerCase().includes('price') || h.toLowerCase().includes('cost')) || numericHeaders[1];
    const quantityMetric = numericHeaders.find(h => h.toLowerCase().includes('quantity') || h.toLowerCase().includes('units')) || numericHeaders[2];
    const categoryDimension = stringHeaders.find(h => h.toLowerCase().includes('category') || h.toLowerCase().includes('product')) || stringHeaders[0];
    const dateDimension = dateHeaders[0];

    // --- Render Logic for Each Page ---

    // --- PAGE 2: CATEGORIES ---
    if (primaryMetric && categoryDimension) {
        const chartBar = createChartConfig('bar', data, categoryDimension, primaryMetric, 'sum', 'chart-category-bar');
        if (chartBar) {
            const summaryBar = generateChartSummary(chartBar.type, chartBar.aggregated, categoryDimension, primaryMetric);
            document.getElementById('summary-category-bar').innerHTML = summaryBar;
        }
        
        const chartPareto = createChartConfig('pareto', data, categoryDimension, primaryMetric, 'sum', 'chart-pareto');
        if (chartPareto) {
            const summaryPareto = generateChartSummary(chartPareto.type, chartPareto.aggregated, categoryDimension, primaryMetric, chartPareto.extraData);
            document.getElementById('summary-pareto').innerHTML = summaryPareto;
        }

        const chartPie = createChartConfig('pie', data, categoryDimension, 'N/A', 'count', 'chart-category-pie');
        if (chartPie) {
            const summaryPie = generateChartSummary(chartPie.type, chartPie.aggregated, categoryDimension, 'N/A');
            document.getElementById('summary-category-pie').innerHTML = summaryPie;
        }
    }


    // --- PAGE 3: DISTRIBUTION ---
    if (priceMetric) {
        const chartHist = createChartConfig('histogram', data, priceMetric, 'N/A', 'count', 'chart-price-hist');
        if (chartHist) {
            const summaryHist = generateChartSummary(chartHist.type, null, priceMetric, 'N/A');
            document.getElementById('summary-price-hist').innerHTML = summaryHist;
        }

        const chartBox = createChartConfig('boxplot', data, priceMetric, 'N/A', 'count', 'chart-price-box');
        if (chartBox) {
            const summaryBox = generateChartSummary(chartBox.type, null, priceMetric, 'N/A');
            document.getElementById('summary-price-box').innerHTML = summaryBox;
        }
    }

    // --- PAGE 4: RELATIONSHIPS ---
    if (dateDimension && primaryMetric) {
        const chartTrend = createChartConfig('line', data, dateDimension, primaryMetric, 'sum', 'chart-sales-trend');
        if (chartTrend) {
            const summaryTrend = generateChartSummary(chartTrend.type, chartTrend.aggregated, dateDimension, primaryMetric, chartTrend.extraData);
            document.getElementById('summary-sales-trend').innerHTML = summaryTrend;
        }
    }

    if (quantityMetric && priceMetric) {
        const chartScatter = createChartConfig('scatter', data, quantityMetric, priceMetric, 'N/A', 'chart-quantity-price');
        if (chartScatter) {
            const summaryScatter = generateChartSummary(chartScatter.type, null, quantityMetric, priceMetric, chartScatter.extraData);
            document.getElementById('summary-quantity-price').innerHTML = summaryScatter;
        }
    }

    // --- PAGE 1: OVERVIEW (Rerun stats for filtered data) ---
    updateSummaryTable(dataConfig.filteredData);
    
    // --- Rerender active page if it's not custom ---
    if(activePage !== 'custom') {
        document.getElementById(`page-${activePage}`).style.display = 'block';
    }
}


/** Renders the correlation matrix as a heatmap table. */
function renderHeatmap() {
    const data = dataConfig.filteredData;
    if (data.length === 0) {
        showMessage("Data Error", "Please upload and process data first.");
        return;
    }

    const numericHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'number');
    const table = document.getElementById('correlationTable');
    table.innerHTML = '<p class="text-primary-color dark:text-blue-300 animate-pulse">Calculating correlation matrix...</p>';
    
    if (numericHeaders.length < 2) {
        table.innerHTML = '<tr><td>Requires at least two numeric columns to calculate correlation.</td></tr>';
        return;
    }

    // Prepare correlation matrix
    const matrix = [];
    const numericData = {};
    numericHeaders.forEach(h => {
        numericData[h] = data.map(row => row[h]);
    });

    // Calculate correlations
    let strongestCorr = { value: 0, h1: '', h2: '' };
    for (let i = 0; i < numericHeaders.length; i++) {
        matrix[i] = [];
        for (let j = 0; j < numericHeaders.length; j++) {
            const x = numericData[numericHeaders[i]];
            const y = numericData[numericHeaders[j]];
            const corr = calculateCorrelation(x, y);
            matrix[i][j] = corr;
            
            if (i !== j && Math.abs(corr) > Math.abs(strongestCorr.value)) {
                 strongestCorr = { value: corr, h1: numericHeaders[i], h2: numericHeaders[j] };
            }
        }
    }

    // Render HTML table
    let html = '<thead><tr><th class="p-2 border bg-gray-100 dark:bg-gray-800"></th>';
    numericHeaders.forEach(h => { html += `<th class="p-2 border bg-gray-100 dark:bg-gray-800">${h}</th>`; });
    html += '</tr></thead><tbody>';

    for (let i = 0; i < numericHeaders.length; i++) {
        html += `<tr><th class="p-2 border bg-gray-100 dark:bg-gray-800 text-left">${numericHeaders[i]}</th>`;
        for (let j = 0; j < numericHeaders.length; j++) {
            const value = matrix[i][j];
            const displayValue = isNaN(value) ? 'N/A' : value.toFixed(2);

            // Color scale based on current theme
            const isDark = document.body.classList.contains('dark');
            let bgColor = isDark ? 'bg-gray-700' : 'bg-white';
            let textColor = isDark ? 'text-gray-200' : 'text-gray-800';

            if (!isNaN(value)) {
                const absValue = Math.abs(value);
                
                if (absValue > 0.8) { bgColor = value > 0 ? 'bg-blue-600' : 'bg-red-600'; textColor = 'text-white font-bold'; } 
                else if (absValue > 0.5) { bgColor = value > 0 ? 'bg-blue-400' : 'bg-red-400'; } 
                else if (absValue > 0.2) { bgColor = value > 0 ? 'bg-blue-200' : 'bg-red-200'; } 
                else { bgColor = isDark ? 'bg-gray-600' : 'bg-gray-100'; } 
                
                if (absValue > 0.8 && !isDark) textColor = 'text-white font-bold';
                else if (absValue < 0.8) textColor = isDark ? 'text-gray-900' : 'text-gray-900';
            }

            html += `<td class="p-2 border ${bgColor} ${textColor} text-sm">${displayValue}</td>`;
        }
        html += '</tr>';
    }
    html += '</tbody>';
    table.innerHTML = html;
    
    // Add heatmap summary
    const heatmapSummary = document.getElementById('summary-heatmap');
    if (Math.abs(strongestCorr.value) > 0.5) {
        const relationship = strongestCorr.value > 0 ? 'strong positive' : 'strong negative';
        heatmapSummary.innerHTML = `<span class="font-bold text-primary-color dark:text-blue-300">Heatmap Analysis:</span> The **strongest correlation** is found between **${strongestCorr.h1}** and **${strongestCorr.h2}** with a coefficient of **${strongestCorr.value.toFixed(2)}**, indicating a ${relationship} relationship.`;
    } else {
         heatmapSummary.innerHTML = `<span class="font-bold text-primary-color dark:text-blue-300">Heatmap Analysis:</span> No strong correlations (above 0.5 or below -0.5) were identified between the current numeric variables.`;
    }
}

// --- AI Insights Logic ---

function generateInsights() {
    if (dataConfig.filteredData.length === 0) {
        showMessage("Data Error", "Please upload and process data first.");
        return;
    }

    const insightsOutput = document.getElementById('insightsOutput');
    insightsOutput.innerHTML = '<p class="text-purple-600 dark:text-purple-300 animate-pulse font-medium">Analyzing data and generating key insights...</p>';

    const insights = [];
    const stats = dataConfig.stats;
    const numericHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'number');
    const categoricalHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'string');

    // 1. Data Quality Insight
    insights.push(`<span class="font-bold">Data Quality Summary:</span> ${dataConfig.duplicatesRemoved.toLocaleString()} duplicate rows and ${dataConfig.totalMissingFixed.toLocaleString()} missing values were handled during preprocessing. Outlier action: ${document.getElementById('outlierAction').value.toUpperCase()}.`);

    // 2. Metric Extremes Insight (e.g., Sales, Price)
    const primaryMetric = numericHeaders.find(h => h.toLowerCase().includes('sales') || h.toLowerCase().includes('revenue')) || numericHeaders[0];
    if (primaryMetric && stats[primaryMetric] && stats[primaryMetric].count > 0) {
        const { min, max, mean, std } = stats[primaryMetric];
        insights.push(`<span class="font-bold">Key Metric Focus (${primaryMetric}):</span> Values range from **${formatNumber(min)}** to **${formatNumber(max)}**. The average value is **${formatNumber(mean)}** with a standard deviation of **${formatNumber(std)}**, indicating ${std > mean / 2 ? 'moderate' : 'low'} variability.`);
    }

    // 3. Categorical Distribution Insight (Top Category)
    const primaryDimension = categoricalHeaders.find(h => h.toLowerCase().includes('category') || h.toLowerCase().includes('product')) || categoricalHeaders[0];
    if (primaryDimension) {
        const agg = aggregateData(primaryDimension, 'N/A', 'count', dataConfig.filteredData);
        const topCategory = agg.labels[0];
        const topCount = agg.data[0];
        const totalCount = agg.data.reduce((a, b) => a + b, 0);
        const percentage = ((topCount / totalCount) * 100).toFixed(1);

        insights.push(`<span class="font-bold">Distribution Insight (${primaryDimension}):</span> The most dominant category is **"${topCategory}"**, accounting for **${percentage}%** of the total records (${topCount.toLocaleString()} units).`);
    }

    // 4. Strongest Correlation Insight (re-run logic from Heatmap)
    const corrHeaders = dataConfig.headers.filter(h => dataConfig.types[h] === 'number');
    const numericData = {};
    corrHeaders.forEach(h => { numericData[h] = dataConfig.filteredData.map(row => row[h]); });

    let maxCorr = { value: 0, pair: null };
    for (let i = 0; i < corrHeaders.length; i++) {
        for (let j = i + 1; j < corrHeaders.length; j++) {
            const corr = calculateCorrelation(numericData[corrHeaders[i]], numericData[corrHeaders[j]]);
            const absCorr = Math.abs(corr);
            if (!isNaN(corr) && absCorr > maxCorr.value) {
                maxCorr = { value: absCorr, pair: [corrHeaders[i], corrHeaders[j], corr] };
            }
        }
    }

    if (maxCorr.pair) {
        const [h1, h2, corr] = maxCorr.pair;
        const relationship = corr > 0 ? 'positive' : 'negative';
        const strength = maxCorr.value > 0.7 ? 'strong' : (maxCorr.value > 0.4 ? 'moderate' : 'weak');
        insights.push(`<span class="font-bold">Bivariate Relationship:</span> There is a **${strength} ${relationship} correlation** (${corr.toFixed(2)}) between **${h1}** and **${h2}**. This suggests they tend to move together.`);
    }

    // Delay output slightly for a "thinking" effect
    setTimeout(() => {
        insightsOutput.innerHTML = insights.map(i => `<p class="border-l-4 border-purple-400 pl-3 py-2 bg-gray-50 dark:bg-gray-700 rounded-md shadow-sm">${i}</p>`).join('');
        if (insights.length === 0) {
            insightsOutput.innerHTML = '<p class="text-gray-500 dark:text-gray-400">No significant insights generated. Please ensure your data contains sufficient numeric and categorical columns.</p>';
        }
    }, 500);
}

/** Updates the summary table in the UI. */
function updateSummaryTable(dataToUse = dataConfig.cleanData) {
    // Recalculate stats for the data used in the summary (usually the final clean data)
    calculateDescriptiveStats(dataToUse);
    const stats = dataConfig.stats;
    const headers = dataConfig.headers;
    const summaryHeader = document.getElementById('summaryHeader');
    const summaryBody = document.getElementById('summaryBody');

    if (headers.length === 0) {
        summaryHeader.innerHTML = '';
        summaryBody.innerHTML = '';
        return;
    }

    const numericStats = ['nullCount', 'mean', 'median', 'std', 'min', 'max', 'q1', 'q3'];
    const categoricalStats = ['nullCount', 'uniqueCount', 'mode'];

    summaryHeader.innerHTML = `
        <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider sticky top-0">Column</th>
        <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider sticky top-0">Type</th>
        ${numericStats.map(s => `<th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider sticky top-0">${s.toUpperCase()}</th>`).join('')}
    `;

    summaryBody.innerHTML = headers.map(header => {
        const stat = stats[header];
        let statCells = '';

        if (stat.dataType === 'number') {
            statCells = numericStats.map(s => {
                const value = stat[s] !== undefined ? stat[s] : 'N/A';
                const formattedValue = typeof value === 'number' ? formatNumber(value) : value;
                return `<td class="px-6 py-4 whitespace-nowrap text-sm">${formattedValue}</td>`;
            }).join('');
        } else {
            statCells = `
                <td class="px-6 py-4 whitespace-nowrap text-sm">${stat.nullCount.toLocaleString()}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm">${stat.uniqueCount !== undefined ? stat.uniqueCount.toLocaleString() : 'N/A'}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm">${stat.mode || 'N/A'}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-400" colspan="${numericStats.length - 3}">N/A</td>
            `;
        }

        return `
            <tr class="hover:bg-gray-50 dark:hover:bg-gray-600">
                <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-primary-color dark:text-blue-400">${header}</td>
                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">${stat.dataType.toUpperCase()}</td>
                ${statCells}
            </tr>
        `;
    }).join('');

    document.getElementById('summarySection').classList.remove('hidden');
}


/** Updates the dimension and metric dropdowns. */
function updateSelectors() {
    const dimensionSelect = document.getElementById('dimensionSelect');
    const metricSelect = document.getElementById('metricSelect');
    const filterColumnSelect = document.getElementById('filterColumn');

    dimensionSelect.innerHTML = '<option value="">-- Select Dimension --</option>';
    metricSelect.innerHTML = '<option value="N/A">Record Count (N/A)</option>';
    filterColumnSelect.innerHTML = '<option value="none">-- Select Filter Column --</option>';

    dataConfig.headers.forEach(header => {
        const option = document.createElement('option');
        option.value = header;
        option.textContent = `${header} (${dataConfig.types[header].toUpperCase()})`;

        dimensionSelect.appendChild(option.cloneNode(true));

        if (dataConfig.types[header] === 'number') {
            metricSelect.appendChild(option.cloneNode(true));
        }
        
        if (dataConfig.types[header] === 'string') {
            filterColumnSelect.appendChild(option.cloneNode(true));
        }
    });
    
    // Initial date filter setup
    const dateHeader = dataConfig.headers.find(h => dataConfig.types[h] === 'date');
    if (dateHeader) {
         document.getElementById('dateFilterSection').style.display = 'flex';
         
         const dates = dataConfig.cleanData.map(row => new Date(row[dateHeader]).getTime()).filter(t => !isNaN(t));
         const minDate = new Date(Math.min(...dates));
         const maxDate = new Date(Math.max(...dates));
         
         document.getElementById('startDate').value = toDateString(minDate) || '';
         document.getElementById('endDate').value = toDateString(maxDate) || '';
    } else {
         document.getElementById('dateFilterSection').style.display = 'none';
    }


    // Set smart defaults
    dimensionSelect.value = dataConfig.headers.find(h => h.toLowerCase().includes('category') && dataConfig.types[h] === 'string') || dataConfig.headers[0] || '';
    metricSelect.value = dataConfig.headers.find(h => h.toLowerCase().includes('sales') && dataConfig.types[h] === 'number') || 'N/A';
}


// --- Main Execution Flow ---

/** Initiates the file upload and parsing process. */
function handleFileUpload() {
    const fileInput = document.getElementById('fileInput');
    const file = fileInput.files[0];
    const errorElement = document.getElementById('fileError');
    const loadingElement = document.getElementById('loadingIndicator');

    errorElement.classList.add('hidden');
    loadingElement.classList.remove('hidden');

    if (!file) {
        errorElement.textContent = "Please select a file (.csv, .xlsx, .json).";
        errorElement.classList.remove('hidden');
        loadingElement.classList.add('hidden');
        return;
    }
    
    const fileName = file.name.toLowerCase();

    // Clear previous data
    dataConfig = { rawData: [], cleanData: [], filteredData: [], headers: [], types: {}, stats: {}, totalMissingFixed: 0, duplicatesRemoved: 0, outliersHandled: 0, charts: {}, filterState: { column: 'none', value: 'all', start: null, end: null } };
    document.getElementById('tabNavigation').classList.add('hidden');
    document.querySelectorAll('.page-content').forEach(p => p.classList.add('hidden'));
    document.getElementById('kpiSection').classList.add('hidden');
    document.getElementById('chartControls').classList.add('hidden');
    document.getElementById('customColumnSection').style.display = 'none';
    document.getElementById('insightsOutput').innerHTML = '<p class="text-gray-500 dark:text-gray-400">Click the button above to generate automated statistical summaries and key findings from your processed data.</p>';
    document.getElementById('correlationTable').innerHTML = '';


    const onParsed = (data) => {
        loadingElement.classList.add('hidden');
        if (!data || data.length === 0 || Object.keys(data[0] || {}).length === 0) {
            showMessage("Data Error", "The uploaded file appears empty or improperly formatted.");
            return;
        }
        
        // 1. Remove Duplicates
        let processedData = removeDuplicates(data);
        
        // 2. Auto-Detect Types & Convert
        const { cleanedData, columnTypes } = autoTypeDetectionAndConversion(processedData);
        dataConfig.cleanData = cleanedData;
        dataConfig.types = columnTypes;
        dataConfig.headers = Object.keys(cleanedData[0] || {});

        // 3. Handle Missing Values (Imputation/Drop)
        calculateDescriptiveStats(dataConfig.cleanData); // Stats needed for imputation
        handleMissingValues(dataConfig.cleanData, document.getElementById('missingValueAction').value, dataConfig.stats, dataConfig.types);
        
        // 4. Handle Outliers (Cap/Remove)
        calculateDescriptiveStats(dataConfig.cleanData); // Recalc stats after imputation
        handleOutliers(document.getElementById('outlierAction').value);
        
        // 5. Final Recalculate Statistics
        calculateDescriptiveStats(dataConfig.cleanData);
        dataConfig.filteredData = [...dataConfig.cleanData]; // Start with all data filtered
        
        // 6. Update UI
        updateSelectors();
        
        // Update KPIs
        document.getElementById('kpiTotalRows').textContent = dataConfig.cleanData.length.toLocaleString();
        document.getElementById('kpiTotalCols').textContent = dataConfig.headers.length.toLocaleString();
        document.getElementById('kpiDuplicates').textContent = dataConfig.duplicatesRemoved.toLocaleString();
        document.getElementById('kpiMissingFixed').textContent = dataConfig.totalMissingFixed.toLocaleString();
        document.getElementById('kpiSection').classList.remove('hidden');
        
        document.getElementById('chartControls').classList.remove('hidden');
        document.getElementById('customColumnSection').style.display = 'block';
        document.getElementById('tabNavigation').classList.remove('hidden');
        
        // Initial filter setup and chart render
        populateFilterValues(); // Populates filter dropdowns & applies initial filter
        switchPage('overview'); // Go to the first page
    };

    // --- File Type Parsers ---

    if (fileName.endsWith('.csv')) {
        Papa.parse(file, {
            header: true, skipEmptyLines: true, dynamicTyping: false,
            complete: (results) => onParsed(results.data),
            error: (err) => { loadingElement.classList.add('hidden'); showMessage("CSV Parsing Error", `Failed to parse CSV file: ${err.message}.`); }
        });
    } else if (fileName.endsWith('.xlsx')) {
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const sheetName = workbook.SheetNames[0];
                const jsonSheet = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1 });
                
                // Convert array of arrays to array of objects (using first row as headers)
                if (jsonSheet.length < 1) throw new Error("Sheet is empty.");
                const headers = jsonSheet[0];
                const dataArray = jsonSheet.slice(1).map(row => {
                    const obj = {};
                    headers.forEach((header, i) => {
                        obj[header] = row[i];
                    });
                    return obj;
                }).filter(obj => Object.values(obj).some(v => v !== null && v !== undefined && String(v).trim() !== '')); // Remove empty rows

                onParsed(dataArray);
            } catch (e) {
                loadingElement.classList.add('hidden'); showMessage("Excel Parsing Error", `Failed to read XLSX file. Ensure the first sheet has headers and the file is valid. Error: ${e.message}`);
            }
        };
        reader.onerror = () => {
             loadingElement.classList.add('hidden'); showMessage("File Read Error", "Failed to read the file.");
        };
        reader.readAsArrayBuffer(file);
    } else if (fileName.endsWith('.json')) {
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const json = JSON.parse(e.target.result);
                if (!Array.isArray(json) || json.length === 0) throw new Error("JSON is not a valid array of records.");
                onParsed(json);
            } catch (e) {
                loadingElement.classList.add('hidden'); showMessage("JSON Parsing Error", `Failed to parse JSON file. Ensure it is a valid array of objects. Error: ${e.message}`);
            }
        };
        reader.onerror = () => {
             loadingElement.classList.add('hidden'); showMessage("File Read Error", "Failed to read the file.");
        };
        reader.readAsText(file);
    } else {
        loadingElement.classList.add('hidden');
        errorElement.textContent = "Unsupported file type. Please upload .csv, .xlsx, or .json.";
        errorElement.classList.remove('hidden');
    }
}

// --- NEW: AI Chat Assistant Logic ---
function toggleChat() {
    const chatContainer = document.getElementById('chat-container');
    chatContainer.classList.toggle('hidden');
    if (!chatContainer.classList.contains('hidden') && !isChatInitialized) {
        addMessageToChat('ai', 'Hello! How can I help you analyze the data? You can ask things like "What is the total sales?" or "Show me the top 3 products".');
        isChatInitialized = true;
    }
}

function addMessageToChat(sender, message) {
    const chatBox = document.getElementById('chat-box');
    const messageDiv = document.createElement('div');
    messageDiv.classList.add('chat-message', sender === 'user' ? 'user-message' : 'ai-message');
    messageDiv.textContent = message;
    chatBox.appendChild(messageDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function sendChatMessage() {
    const chatInput = document.getElementById('chat-input');
    const message = chatInput.value.trim();
    if (message) {
        addMessageToChat('user', message);
        handleChatQuery(message);
        chatInput.value = '';
    }
}

// UPDATED: More robust chat query handling
function handleChatQuery(query) {
    const lowerQuery = query.toLowerCase();
    let response = "I'm not sure how to answer that. Try asking about sales, products, or categories, or ask for the 'average price'.";

    if (dataConfig.filteredData.length === 0) {
        response = "Please upload and process some data first.";
        addMessageToChat('ai', response);
        return;
    }

    // Helper function to find a column by keywords
    const findColumn = (keywords) => {
        return dataConfig.headers.find(h => 
            keywords.some(keyword => h.toLowerCase().includes(keyword))
        );
    };

    // Total Sales/Revenue
    if (lowerQuery.includes('total sales') || lowerQuery.includes('total revenue')) {
        const salesCol = findColumn(['sales', 'revenue', 'amount', 'price']);
        if (salesCol) {
            const totalSales = dataConfig.filteredData.reduce((sum, row) => sum + (parseNumericValue(row[salesCol]) || 0), 0);
            response = `The total for "${salesCol}" is ${formatNumber(totalSales)}.`;
        } else {
            response = "I couldn't find a sales, revenue, or amount column.";
        }
    } 
    // Top N items
    else if (lowerQuery.includes('top')) {
        const topN = parseInt(lowerQuery.match(/\d+/)?.[0] || 3);
        const categoryCol = findColumn(['category', 'product', 'item', 'name']);
        const salesCol = findColumn(['sales', 'revenue', 'amount', 'price']);

        if (categoryCol && salesCol) {
            const aggData = aggregateData(categoryCol, salesCol, 'sum');
            const topItems = aggData.labels.slice(0, topN).join(', ');
            response = `The top ${topN} items by "${salesCol}" are: ${topItems}.`;
        } else {
            response = `I need a category/product column and a sales/revenue column to determine the top items. I found: ${categoryCol ? `Category column: "${categoryCol}"` : 'No category column'}, ${salesCol ? `Sales column: "${salesCol}"` : 'No sales column'}.`;
        }
    }
    // Average Price/Cost
    else if (lowerQuery.includes('average') || lowerQuery.includes('mean')) {
        const priceCol = findColumn(['price', 'cost']);
         if (priceCol) {
            const total = dataConfig.filteredData.reduce((sum, row) => sum + (parseNumericValue(row[priceCol]) || 0), 0);
            const count = dataConfig.filteredData.length;
            response = `The average for "${priceCol}" is ${formatNumber(total / count)}.`;
        } else {
            response = "I couldn't find a price or cost column to calculate the average.";
        }
    }

    addMessageToChat('ai', response);
}


// --- NEW: Time-Series Forecasting ---
function forecastSales() {
    const periods = parseInt(document.getElementById('forecast-periods').value);
    if (isNaN(periods) || periods <= 0) {
        showMessage("Forecast Error", "Please enter a valid number of periods to forecast.");
        return;
    }

    const chartInstance = Chart.getChart('chart-sales-trend');
    if (!chartInstance) {
        showMessage("Forecast Error", "Please generate the sales trend chart first.");
        return;
    }

    const originalData = chartInstance.data.datasets[0].data;
    const originalLabels = chartInstance.data.labels;
    const n = originalData.length;

    if (n < 2) {
        showMessage("Forecast Error", "Not enough data to create a forecast.");
        return;
    }

    // Simple linear regression for forecasting
    const dataPoints = originalData.map((y, i) => ({ x: i, y: y }));
    const regression = calculateLinearRegression(dataPoints);
    
    const forecastData = [];
    const forecastLabels = [...originalLabels];
    
    for (let i = 0; i < periods; i++) {
        const x = n + i;
        const y = regression.m * x + regression.b;
        forecastData.push(y);
        
        // Extrapolate date labels
        const lastDate = new Date(originalLabels[n - 1]);
        lastDate.setDate(lastDate.getDate() + (i + 1));
        forecastLabels.push(toDateString(lastDate));
    }
    
    // Create a new dataset for the forecast, padded with nulls
    const forecastDataset = {
        label: `Forecast (${periods} periods)`,
        data: new Array(n - 1).fill(null).concat([originalData[n-1]], forecastData),
        borderColor: 'red',
        borderDash: [5, 5],
        borderWidth: 2,
        pointRadius: 3,
        fill: false,
        type: 'line'
    };
    
    // Remove old forecast if exists
    if(chartInstance.data.datasets.length > 2) {
        chartInstance.data.datasets.pop();
    }
    
    chartInstance.data.datasets.push(forecastDataset);
    chartInstance.data.labels = forecastLabels;
    chartInstance.update();
}

// --- Expose functions globally ---
window.handleFileUpload = handleFileUpload;
window.renderChart = renderChart;
window.downloadChart = downloadChart;
window.generateInsights = generateInsights;
window.renderHeatmap = renderHeatmap;
window.handleVisualizationChange = handleVisualizationChange;
window.switchPage = switchPage;
window.toggleDarkMode = toggleDarkMode;
window.createDerivedMetric = createDerivedMetric;
window.applyFilters = applyFilters;
window.populateFilterValues = populateFilterValues;
window.exportDataToCSV = exportDataToCSV; // New
window.toggleChat = toggleChat; // New
window.sendChatMessage = sendChatMessage; // New
window.forecastSales = forecastSales; // New

// Initial setup for visualization changes
function handleVisualizationChange() {
    const chartType = document.getElementById('chartTypeSelect').value;
    const metricContainer = document.getElementById('metricSelectContainer');
    const calculationContainer = document.getElementById('calculationSelectContainer');

    // Hide/Show controls for univariate charts (Box Plot/Histogram)
    if (chartType === 'boxplot' || chartType === 'histogram') {
        metricContainer.style.display = 'none';
        calculationContainer.style.display = 'none';
        document.getElementById('metricSelect').value = 'N/A'; // Force N/A
        document.getElementById('calculationSelect').value = 'count'; // Force count
    } else {
        metricContainer.style.display = 'block';
        calculationContainer.style.display = 'block';
    }

    // After adjusting controls, render the custom chart
    renderChart();
}

/** Calculates the Pearson correlation coefficient between two numeric arrays. */
function calculateCorrelation(x, y) {
    const commonData = x.map((xv, index) => ({ x: xv, y: y[index] }))
                     .filter(d => !isNaN(d.x) && !isNaN(d.y));
    
    const n = commonData.length;
    if (n < 2) return NaN;

    const x_values = commonData.map(d => d.x);
    const y_values = commonData.map(d => d.y);

    const meanX = x_values.reduce((a, b) => a + b, 0) / n;
    const meanY = y_values.reduce((a, b) => a + b, 0) / n;

    let numerator = 0;
    let sumX2 = 0;
    let sumY2 = 0;

    for (let i = 0; i < n; i++) {
        const dx = x_values[i] - meanX;
        const dy = y_values[i] - meanY;
        numerator += dx * dy;
        sumX2 += dx * dx;
        sumY2 += dy * dy;
    }

    const denominator = Math.sqrt(sumX2 * sumY2);
    return denominator === 0 ? 0 : numerator / denominator;
}

// Add event listener for chat input 'Enter' key
document.getElementById('chat-input').addEventListener('keypress', function (e) {
    if (e.key === 'Enter') {
        sendChatMessage();
    }
});